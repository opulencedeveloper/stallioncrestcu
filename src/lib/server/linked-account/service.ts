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
import { identityVault, VaultField } from "../utils/identity-vault";
import { LINKED_ANSWERS } from "./constant";
import LinkedAccount from "./entity";
import { LinkedAccountRefusal, LinkedAccountType } from "./enum";
import { LinkedAccountRefused } from "./error";
import { ILinkBody, ILinkedAccount, ILinkedAccountDto, LinkedAccountDocument } from "./interface";

const TYPE_NAMES: Record<LinkedAccountType, string> = { [LinkedAccountType.Checking]: "Checking", [LinkedAccountType.Savings]: "Savings" };

// The member's accounts at other banks, by the bank's name, routing and
// account number, as the member typed them (owner, 2026-12-25). Outside the
// server there is only the last 4. Every change is one transaction with its
// audit record.
class LinkedAccountService {
  public async list(memberId: string): Promise<ILinkedAccountDto[]> {
    const linked = await LinkedAccount.find({ memberId }).sort({ createdAt: 1, _id: 1 }).lean();
    return linked.map((account) => this.toDto(account));
  }

  // The routing number tells two banks apart in the hash only: it is
  // neither kept nor logged.
  public async link(memberId: string, sessionId: string, { bankName, routingNumber, type, accountNumber, nickname }: ILinkBody): Promise<ILinkedAccountDto> {
    // One of the invented banks keeps its id, for the audit record (D100).
    const bankId = config.linkedAccounts.banks.find((bank) => bank.routingNumber === routingNumber)?.id ?? null;
    const number = {
      sealed: identityVault.seal(VaultField.LinkedAccount, memberId, accountNumber),
      last4: accountNumber.slice(-4),
      // With the member in it: the same number of two members can't be
      // matched in the database.
      hash: identityVault.hash(VaultField.LinkedAccount, `${memberId}:${routingNumber}:${accountNumber}`),
    };
    return ledgerService.transaction(async (session) => {
      const linked = await LinkedAccount.find({ memberId }, null, { session }).select("+number.hash").lean();
      if (linked.some((account) => account.number.hash === number.hash)) throw new LinkedAccountRefused(LinkedAccountRefusal.AlreadyLinked);
      const slot = Array.from({ length: config.linkedAccounts.max }, (_, index) => index + 1).find((free) => linked.every((account) => account.slot !== free));
      if (!slot) throw new LinkedAccountRefused(LinkedAccountRefusal.TooMany);
      const [created] = await onDuplicateRetry("Another account was linked first", () =>
        LinkedAccount.create(
          [{ publicId: randomCode(config.accounts.publicIdAlphabet, config.accounts.publicIdLength), memberId, bankName, bankId, type, number, nickname: nickname || null, slot }],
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
    return linked && { id: linked._id, nickname: linked.nickname, ...this.thereOf(linked) };
  }

  public async exists(id: string, session: ClientSession) {
    return Boolean(await LinkedAccount.exists({ _id: id }).session(session));
  }

  // The bank, and the account in the words a transfer shows. An account
  // linked before typed names is at one of the invented banks (D100).
  private thereOf({ bankName, bankId, type, number }: Pick<ILinkedAccount, "bankName" | "bankId" | "type" | "number">) {
    const name = bankName ?? config.linkedAccounts.banks.find(({ id }) => id === bankId)?.name;
    if (!name) throw new Error("A linked account has no bank name");
    return { bank: { name }, account: { name: TYPE_NAMES[type], maskedNumber: `••••${number.last4}`, ...LINKED_ANSWERS[number.last4] } };
  }

  private toDto(linked: ILinkedAccount): ILinkedAccountDto {
    const { bank, account } = this.thereOf(linked);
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
        // Never the number, the nickname or the typed bank name: the member
        // may write anything there.
        details: { bankId: linked.bankId ?? null, type: linked.type },
      },
      session,
    );
  }
}

export const linkedAccountService = new LinkedAccountService();
