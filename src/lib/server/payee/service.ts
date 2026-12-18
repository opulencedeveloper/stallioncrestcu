import { ClientSession } from "mongoose";
import { formatCents } from "../../../utils/money";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import config from "../config";
import { onDuplicateRetry } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import { Transfer } from "../transfer/entity";
import { TransferKind } from "../transfer/enum";
import { MEMBER_ROLE } from "../utils/auth";
import { randomCode } from "../utils/random-code";
import { BILLERS } from "./constant";
import Payee from "./entity";
import { PayeeRefusal } from "./enum";
import { PayeeRefused } from "./error";
import { IAddPayeeBody, IBiller, IBillerAccount, IBillerDto, IPayee, IPayeeDto, IPayeeUse, PayeeDocument } from "./interface";

// Something else that may still use a payee, asked before it is removed.
// Schedules register theirs (schedule/service.ts), so this module doesn't
// depend on them.
type UseCheck = (payeeId: string, session: ClientSession) => Promise<{ description: string; scheduleId: string } | null>;
const useChecks: UseCheck[] = [];

// The member's payees, picked from the invented billers (D52). Every change
// is one transaction with its audit record.
class PayeeService {
  public registerUseCheck(check: UseCheck) {
    useChecks.push(check);
  }

  public async list(memberId: string): Promise<IPayeeDto[]> {
    const payees = await Payee.find({ memberId }).sort({ createdAt: 1, _id: 1 }).lean();
    return payees.map((payee) => this.toDto(payee));
  }

  public async billers(memberId: string): Promise<IBillerDto[]> {
    const added = new Set((await Payee.find({ memberId }, { billerId: 1, sampleId: 1 }).lean()).map(({ billerId, sampleId }) => `${billerId}/${sampleId}`));
    return BILLERS.map(({ id, name, category, accounts }) => ({
      id,
      name,
      category,
      accounts: accounts.map((account) => ({ id: account.id, maskedNumber: account.maskedNumber, isAdded: added.has(`${id}/${account.id}`) })),
    }));
  }

  public async add(memberId: string, sessionId: string, { billerId, accountId, nickname }: IAddPayeeBody): Promise<IPayeeDto> {
    if (!this.find(billerId, accountId)) throw new PayeeRefused(PayeeRefusal.NotFound);
    return ledgerService.transaction(async (session) => {
      const payees = await Payee.find({ memberId }, null, { session }).lean();
      if (payees.some((payee) => payee.billerId === billerId && payee.sampleId === accountId)) throw new PayeeRefused(PayeeRefusal.AlreadyAdded);
      const slot = Array.from({ length: config.payees.max }, (_, index) => index + 1).find((free) => payees.every((payee) => payee.slot !== free));
      if (!slot) throw new PayeeRefused(PayeeRefusal.TooMany);
      const [created] = await onDuplicateRetry("Another payee was added first", () =>
        Payee.create(
          [{ publicId: randomCode(config.accounts.publicIdAlphabet, config.accounts.publicIdLength), memberId, billerId, sampleId: accountId, nickname: nickname || null, slot }],
          { session },
        ),
      );
      await this.audit(AuditAction.PayeeAdded, created, memberId, sessionId, session);
      return this.toDto(created);
    });
  }

  // Null when it isn't the member's or doesn't exist (SEC-009).
  public async rename(memberId: string, sessionId: string, publicId: string, nickname: string): Promise<IPayeeDto | null> {
    return ledgerService.transaction(async (session) => {
      const before = await Payee.findOneAndUpdate({ publicId, memberId }, { $set: { nickname: nickname || null } }, { session, returnDocument: "before" });
      if (!before) return null;
      if ((before.nickname ?? "") !== nickname) await this.audit(AuditAction.PayeeRenamed, before, memberId, sessionId, session);
      before.nickname = nickname || null;
      return this.toDto(before);
    });
  }

  // Refused while a payment to it has a step to come or an active schedule
  // uses it, naming which. A payment or schedule made at the same time
  // writes to the same record (`use`), so one of the two starts over and
  // sees the other.
  public async remove(memberId: string, sessionId: string, publicId: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const payee = await Payee.findOneAndDelete({ publicId, memberId }, { session });
      if (!payee) return false;
      const payment = await Transfer.findOne({ kind: TransferKind.BillPay, payeeId: payee._id, completedAt: null }, { reference: 1, amountCents: 1 }, { session }).sort({ _id: 1 }).lean();
      if (payment) {
        throw new PayeeRefused(PayeeRefusal.InUse, {
          reference: payment.reference,
          description: `Your payment of ${formatCents(payment.amountCents)} to this payee (reference ${payment.reference}) isn't finished yet. You can remove the payee after it is.`,
        });
      }
      for (const check of useChecks) {
        const used = await check(String(payee._id), session);
        if (used) throw new PayeeRefused(PayeeRefusal.InUse, { scheduleId: used.scheduleId, description: `${used.description} uses this payee. Cancel that schedule first.` });
      }
      await this.audit(AuditAction.PayeeRemoved, payee, memberId, sessionId, session);
      return true;
    });
  }

  // For a payment or a schedule being made, in its transaction.
  public async use(memberId: string, publicId: string, session: ClientSession): Promise<IPayeeUse | null> {
    const payee = await Payee.findOneAndUpdate({ publicId, memberId }, { $inc: { uses: 1 } }, { session, returnDocument: "after" }).lean();
    return payee && this.useOf(payee);
  }

  // By database id, for a schedule's run and the cut-off. Counts as a use.
  public async useById(id: string, session: ClientSession): Promise<(IPayeeUse & { publicId: string }) | null> {
    const payee = await Payee.findOneAndUpdate({ _id: id }, { $inc: { uses: 1 } }, { session, returnDocument: "after" }).lean();
    return payee && { ...this.useOf(payee), publicId: payee.publicId };
  }

  public async exists(id: string, session: ClientSession) {
    return Boolean(await Payee.exists({ _id: id }).session(session));
  }

  public async findById(id: string) {
    const payee = await Payee.findById(id).lean();
    return payee && { ...this.useOf(payee), publicId: payee.publicId };
  }

  public nameOf({ biller, account, nickname }: Pick<IPayeeUse, "biller" | "account" | "nickname">) {
    return nickname ?? `${biller.name} ${account.maskedNumber}`;
  }

  private useOf(payee: IPayee & { _id: IPayeeUse["id"] }): IPayeeUse {
    const { biller, account } = this.sampleOf(payee);
    return { id: payee._id, biller, account, nickname: payee.nickname };
  }

  private find(billerId: string, accountId: string): { biller: IBiller; account: IBillerAccount } | null {
    const biller = BILLERS.find(({ id }) => id === billerId);
    const account = biller?.accounts.find(({ id }) => id === accountId);
    return biller && account ? { biller, account } : null;
  }

  private sampleOf({ billerId, sampleId }: Pick<IPayee, "billerId" | "sampleId">) {
    const found = this.find(billerId, sampleId);
    if (!found) throw new Error("A payee's biller isn't in the list any more");
    return found;
  }

  private toDto(payee: IPayee): IPayeeDto {
    const { biller, account } = this.sampleOf(payee);
    return { id: payee.publicId, billerName: biller.name, category: biller.category, maskedNumber: account.maskedNumber, nickname: payee.nickname };
  }

  private audit(action: AuditAction, payee: PayeeDocument, memberId: string, sessionId: string, session: ClientSession) {
    return auditService.record(
      {
        actor: { type: AuditActorType.Member, id: memberId, role: MEMBER_ROLE },
        action,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.Payee, id: payee.id },
        sessionId,
        // Never the nickname: the member may write anything there.
        details: { billerId: payee.billerId, sampleId: payee.sampleId },
      },
      session,
    );
  }
}

export const payeeService = new PayeeService();
