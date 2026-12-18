import { ClientSession } from "mongoose";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import config from "../config";
import { onDuplicateRetry } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import { Transfer } from "../transfer/entity";
import { Schedule } from "../schedule/entity";
import { ScheduleStatus } from "../schedule/enum";
import { scheduleRules } from "../schedule/rules";
import { randomCode } from "../utils/random-code";
import { SAMPLE_BANKS } from "./constant";
import LinkedAccount from "./entity";
import { LinkedAccountRefusal } from "./enum";
import { LinkedAccountRefused } from "./error";
import { ILinkBody, ILinkedAccount, ILinkedAccountDto, ISampleAccount, ISampleBank, ISampleBankDto, LinkedAccountDocument } from "./interface";

// The member's accounts at other banks, picked from the invented ones
// (D51). Every change is one transaction with its audit record.
class LinkedAccountService {
  public async list(memberId: string): Promise<ILinkedAccountDto[]> {
    const linked = await LinkedAccount.find({ memberId }).sort({ createdAt: 1, _id: 1 }).lean();
    return linked.map((account) => this.toDto(account));
  }

  public async banks(memberId: string): Promise<ISampleBankDto[]> {
    const linked = new Set((await LinkedAccount.find({ memberId }, { sampleId: 1 }).lean()).map(({ sampleId }) => sampleId));
    return SAMPLE_BANKS.map(({ id, name, accounts }) => ({
      id,
      name,
      accounts: accounts.map((account) => ({ id: account.id, name: account.name, maskedNumber: account.maskedNumber, isLinked: linked.has(account.id) })),
    }));
  }

  public async link(memberId: string, sessionId: string, { bankId, accountId, nickname }: ILinkBody): Promise<ILinkedAccountDto> {
    if (!this.find(bankId, accountId)) throw new LinkedAccountRefused(LinkedAccountRefusal.NotFound);
    return ledgerService.transaction(async (session) => {
      const linked = await LinkedAccount.find({ memberId }, null, { session }).lean();
      if (linked.some(({ sampleId }) => sampleId === accountId)) throw new LinkedAccountRefused(LinkedAccountRefusal.AlreadyLinked);
      const slot = Array.from({ length: config.linkedAccounts.max }, (_, index) => index + 1).find((free) => linked.every((account) => account.slot !== free));
      if (!slot) throw new LinkedAccountRefused(LinkedAccountRefusal.TooMany);
      const [created] = await onDuplicateRetry("Another account was linked first", () =>
        LinkedAccount.create(
          [{ publicId: randomCode(config.accounts.publicIdAlphabet, config.accounts.publicIdLength), memberId, bankId, sampleId: accountId, nickname: nickname || null, slot }],
          { session },
        ),
      );
      await this.audit(AuditAction.LinkedAccountAdded, created, memberId, sessionId, session);
      return this.toDto(created);
    });
  }

  // Null when it isn't the member's or doesn't exist (SEC-009).
  public async rename(memberId: string, sessionId: string, publicId: string, nickname: string): Promise<ILinkedAccountDto | null> {
    return ledgerService.transaction(async (session) => {
      const before = await LinkedAccount.findOneAndUpdate({ publicId, memberId }, { $set: { nickname: nickname || null } }, { session, returnDocument: "before" });
      if (!before) return null;
      if ((before.nickname ?? "") !== nickname) await this.audit(AuditAction.LinkedAccountRenamed, before, memberId, sessionId, session);
      before.nickname = nickname || null;
      return this.toDto(before);
    });
  }

  // Refused while a transfer with it has a step to come. A transfer that is
  // submitted at the same time writes to the same record (`use`), so one of
  // the two starts over and sees the other.
  public async remove(memberId: string, sessionId: string, publicId: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const linked = await LinkedAccount.findOneAndDelete({ publicId, memberId }, { session });
      if (!linked) return false;
      if (await Transfer.exists({ linkedAccountId: linked._id, completedAt: null }).session(session)) throw new LinkedAccountRefused(LinkedAccountRefusal.InUse);
      // An active schedule uses it (D54): the refusal names which.
      const schedule = await Schedule.findOne({ linkedAccountId: linked._id, status: ScheduleStatus.Active }, null, { session }).sort({ _id: 1 }).lean();
      if (schedule) throw new LinkedAccountRefused(LinkedAccountRefusal.InUse, { scheduleId: schedule.publicId, description: `${scheduleRules.describe(schedule)} uses this account. Cancel that schedule first.` });
      await this.audit(AuditAction.LinkedAccountRemoved, linked, memberId, sessionId, session);
      return true;
    });
  }

  // For a transfer being submitted, in its transaction.
  public async use(memberId: string, publicId: string, session: ClientSession) {
    const linked = await LinkedAccount.findOneAndUpdate({ publicId, memberId }, { $inc: { uses: 1 } }, { session, returnDocument: "after" }).lean();
    return linked && { id: linked._id, nickname: linked.nickname, ...this.sampleOf(linked) };
  }

  public async exists(id: string, session: ClientSession) {
    return Boolean(await LinkedAccount.exists({ _id: id }).session(session));
  }

  private find(bankId: string, accountId: string): { bank: ISampleBank; account: ISampleAccount } | null {
    const bank = SAMPLE_BANKS.find(({ id }) => id === bankId);
    const account = bank?.accounts.find(({ id }) => id === accountId);
    return bank && account ? { bank, account } : null;
  }

  private sampleOf({ bankId, sampleId }: Pick<ILinkedAccount, "bankId" | "sampleId">) {
    const found = this.find(bankId, sampleId);
    if (!found) throw new Error("A linked account's bank isn't in the list any more");
    return found;
  }

  private toDto(linked: ILinkedAccount): ILinkedAccountDto {
    const { bank, account } = this.sampleOf(linked);
    return { id: linked.publicId, bankName: bank.name, accountName: account.name, maskedNumber: account.maskedNumber, nickname: linked.nickname };
  }

  private audit(action: AuditAction, linked: LinkedAccountDocument, memberId: string, sessionId: string, session: ClientSession) {
    return auditService.record(
      {
        actor: { type: AuditActorType.Member, id: memberId },
        action,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.LinkedAccount, id: linked.id },
        sessionId,
        // Never the nickname: the member may write anything there.
        details: { bankId: linked.bankId, sampleId: linked.sampleId },
      },
      session,
    );
  }
}

export const linkedAccountService = new LinkedAccountService();
