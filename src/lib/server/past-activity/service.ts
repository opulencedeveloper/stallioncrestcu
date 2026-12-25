import { ClientSession } from "mongoose";
import { formatLongDate } from "../../../utils/date";
import { formatCents } from "../../../utils/money";
import { AccountStatus, AccountType, GlCode } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import config from "../config";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { EntrySide, JournalType, LedgerErrorCode } from "../ledger/enum";
import { LedgerError } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import Member from "../member/entity";
import { MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import { Permission } from "../staff/enum";
import { staffService } from "../staff/service";
import { StaffSession } from "../utils/auth";
import { calendarDate } from "../utils/calendar-date";
import { PastActivityDirection, PastActivityRefusal } from "./enum";
import { PastActivityRefused } from "./error";
import { IFinishPastActivityInput, IPastActivityAccountDto, IPastActivityEntryDto, IPastActivityFormDto, IPastActivityInput } from "./interface";

type Answer = (data: unknown) => IStoredAnswer;

const ALLOWED: readonly AccountType[] = [AccountType.Checking, AccountType.Savings];

// Past activity a Manager adds to a member's history (owner, 2026-12-25).
// Each entry is one balanced journal against PAST_ACTIVITY_SIM on the date
// the Manager picks, so the history, the balance and ledger:verify always
// agree. On each member account the dates go in order, as every posting
// (D36): oldest first. An entry before the account's opening moves the
// opening back, while no job has closed a day of it yet (D59). From the
// first past entry until the Manager finishes, the interest and fee jobs
// leave the account alone, so no day closes in between; afterwards they
// catch up from the opening.
class PastActivityService {
  // ----- The form -----

  public async form(staff: StaffSession, memberPublicId: string): Promise<IPastActivityFormDto> {
    const member = await this.member(memberPublicId);
    const today = calendarDate.today();
    const accounts = (await accountService.listForMember(member.id)).filter((account) => ALLOWED.includes(account.type) && account.status === AccountStatus.Open);
    await auditService.record({
      actor: this.actor(staff),
      action: AuditAction.PastActivityViewed,
      outcome: AuditOutcome.Success,
      target: { type: AuditTargetType.Member, id: member.id },
      sessionId: staff.sessionId,
      details: { accounts: accounts.length },
    });
    const { maxAmountCents, maxDescriptionLength } = config.staff.pastActivity;
    return {
      member: { firstName: member.firstName, lastName: member.lastName },
      today,
      maxAmountCents,
      maxDescriptionLength,
      accounts: accounts.map((account) => this.accountDto(account, today)),
    };
  }

  // ----- One entry -----

  public async post(staff: StaffSession, memberPublicId: string, body: IPastActivityInput, key: string, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("past-activity", { memberPublicId, ...body });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return earlier;

      await this.liveStaff(staff, session);
      const member = await this.member(memberPublicId, session);
      const account = await this.account(member, body.accountId, session);
      const today = calendarDate.today();
      this.checkDate(account, body.date, today);
      if (body.direction === PastActivityDirection.Debit) this.checkAvailable(account, body.amountCents);

      // Before today: the jobs wait until the Manager finishes, and an entry
      // before the opening moves the opening back.
      if (body.date < today) await accountService.startHistory(account, body.date, session);

      const otherSide = await accountService.internalId(GlCode.PastActivity, session);
      const memberSide = body.direction === PastActivityDirection.Credit ? EntrySide.Credit : EntrySide.Debit;
      let reference: string;
      try {
        const { journal } = await ledgerService.post(
          {
            type: JournalType.PastActivity,
            memo: body.description,
            initiator: { type: AuditActorType.Staff, id: staff.staffId },
            idempotencyKey: `past-activity:${staff.staffId}:${key}`,
            effectiveDate: body.date,
            entries: [
              { accountId: otherSide, side: memberSide === EntrySide.Credit ? EntrySide.Debit : EntrySide.Credit, amountCents: body.amountCents },
              { accountId: account.id, side: memberSide, amountCents: body.amountCents, description: body.description },
            ],
          },
          session,
        );
        reference = journal.reference;
      } catch (error) {
        if (error instanceof LedgerError && error.code === LedgerErrorCode.InsufficientFunds) throw this.notEnough(account.balanceCents - account.holdsCents);
        if (error instanceof LedgerError && (error.code === LedgerErrorCode.InvalidDate || error.code === LedgerErrorCode.DayClosed)) throw this.tooEarly(this.earliest(account, today));
        if (error instanceof LedgerError && error.code === LedgerErrorCode.AccountNotOpen) throw this.notAllowed();
        throw error;
      }

      await auditService.record(
        {
          actor: this.actor(staff),
          action: AuditAction.PastActivityPosted,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.Account, id: account.id },
          sessionId: staff.sessionId,
          details: { account: accountService.maskedNumber(account), direction: body.direction, amountCents: body.amountCents, date: body.date, reference },
        },
        session,
      );
      const after = (await accountService.findById(account._id, session))!;
      const entry: IPastActivityEntryDto = { reference, date: body.date, direction: body.direction, amountCents: body.amountCents, description: body.description };
      const result = answer({ entry, account: this.accountDto(after, today) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return result;
    });
  }

  // ----- Finishing -----

  // The jobs take the account back and catch up from its opening. True
  // when it was being built.
  public async finish(staff: StaffSession, memberPublicId: string, body: IFinishPastActivityInput): Promise<{ changed: boolean; account: IPastActivityAccountDto }> {
    return ledgerService.transaction(async (session) => {
      await this.liveStaff(staff, session);
      const member = await this.member(memberPublicId, session);
      const account = await this.account(member, body.accountId, session);
      const today = calendarDate.today();
      if (!account.buildingHistory) return { changed: false, account: this.accountDto(account, today) };
      await accountService.finishHistory(account._id, session);
      await auditService.record(
        {
          actor: this.actor(staff),
          action: AuditAction.PastActivityFinished,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.Account, id: account.id },
          sessionId: staff.sessionId,
          details: { account: accountService.maskedNumber(account), openedOn: account.openedOn },
        },
        session,
      );
      account.buildingHistory = false;
      return { changed: true, account: this.accountDto(account, today) };
    });
  }

  // Every refused request by a signed-in staff member (as D45, AUD-001).
  public async auditRefusal(staff: StaffSession, memberPublicId: string, reason: PastActivityRefusal, details: Record<string, unknown> = {}) {
    const member = typeof memberPublicId === "string" && memberPublicId.length <= 64 ? await Member.findOne({ publicId: memberPublicId }, { _id: 1 }).lean() : null;
    return auditService.record({
      actor: this.actor(staff),
      action: AuditAction.PastActivityRefused,
      outcome: AuditOutcome.Failure,
      target: member ? { type: AuditTargetType.Member, id: String(member._id) } : null,
      sessionId: staff.sessionId,
      reason,
      details: { memberId: String(memberPublicId).slice(0, 64), ...details },
    });
  }

  // ----- Rules -----

  // The first date an entry can have: not before the account's latest
  // entry (D36), not on or before a day a job closed (D59), and at most
  // maxDaysBack ago. Null when none is left.
  public earliest(account: Pick<AccountDocument, "lastEffectiveDate" | "closedThrough">, today: string): string | null {
    const dates = [calendarDate.addDays(today, -config.staff.pastActivity.maxDaysBack)];
    if (account.lastEffectiveDate) dates.push(account.lastEffectiveDate);
    if (account.closedThrough) dates.push(calendarDate.addDays(account.closedThrough, 1));
    const first = dates.sort().at(-1)!;
    return first <= today ? first : null;
  }

  private checkDate(account: AccountDocument, date: string, today: string) {
    if (!calendarDate.isValid(date)) throw new PastActivityRefused(PastActivityRefusal.InvalidRequest, 422, "Enter a real date.", { field: "date" });
    if (date > today) throw new PastActivityRefused(PastActivityRefusal.DateInFuture, 422, "Pick today or an earlier date.", { field: "date" });
    const first = this.earliest(account, today);
    if (!first || date < first) throw this.tooEarly(first);
  }

  private checkAvailable(account: AccountDocument, amountCents: number) {
    const available = account.balanceCents - account.holdsCents;
    if (available < amountCents) throw this.notEnough(available);
  }

  private tooEarly(first: string | null) {
    if (!first) return new PastActivityRefused(PastActivityRefusal.DateTooEarly, 422, "No more past activity can be added to this account.", { field: "date", earliestDate: null });
    return new PastActivityRefused(PastActivityRefusal.DateTooEarly, 422, `Pick ${formatLongDate(first)} or later. Entries go in date order, oldest first.`, { field: "date", earliestDate: first });
  }

  private notEnough(availableCents: number) {
    return new PastActivityRefused(PastActivityRefusal.InsufficientFunds, 422, `Only ${formatCents(Math.max(0, availableCents))} is available, so a larger debit can't be added. Add a credit first.`, {
      field: "amountCents",
      availableCents: Math.max(0, availableCents),
    });
  }

  private notAllowed() {
    return new PastActivityRefused(PastActivityRefusal.AccountNotAllowed, 422, "Past activity can go only to an open checking or savings account.", { field: "accountId" });
  }

  // ----- Records -----

  // The staff member as they are now, in this transaction (as D75).
  private async liveStaff(staff: StaffSession, session: ClientSession) {
    const me = await staffService.findActiveById(staff.staffId, session);
    if (!me || !staffService.can(me.role, Permission.PastActivityPost)) throw new PastActivityRefused(PastActivityRefusal.RoleChanged, 403, "Your role doesn't allow this.");
  }

  private async member(publicId: string, session?: ClientSession): Promise<MemberDocument> {
    const member = await memberService.findByPublicId(publicId, session);
    if (!member) throw new PastActivityRefused(PastActivityRefusal.InvalidRequest, 404, "We couldn't find that.");
    return member;
  }

  private async account(member: MemberDocument, publicId: string, session: ClientSession) {
    const account = (await accountService.listForMember(member.id, session)).find((each) => each.publicId === publicId);
    if (!account) throw new PastActivityRefused(PastActivityRefusal.AccountNotAllowed, 404, "We couldn't find that account.", { field: "accountId" });
    if (!ALLOWED.includes(account.type) || account.status !== AccountStatus.Open) throw this.notAllowed();
    return account;
  }

  private async earlier(scope: string, key: string, requestHash: string, session: ClientSession) {
    const stored = await idempotencyService.find(scope, key, session);
    if (!stored) return null;
    if (stored.requestHash !== requestHash) throw new PastActivityRefused(PastActivityRefusal.KeyMismatch, 422, "This request was already used for something else. Nothing changed.");
    return { status: stored.responseStatus, body: stored.responseBody };
  }

  private accountDto(account: AccountDocument, today: string): IPastActivityAccountDto {
    return {
      id: account.publicId!,
      type: account.type,
      maskedNumber: accountService.maskedNumber(account),
      status: account.status,
      balanceCents: account.balanceCents,
      availableCents: account.balanceCents - account.holdsCents,
      openedOn: account.openedOn,
      earliestDate: this.earliest(account, today),
      buildingHistory: Boolean(account.buildingHistory),
    };
  }

  private actor(staff: StaffSession) {
    return { type: AuditActorType.Staff, id: staff.staffId, role: staff.role };
  }

  private scope(staff: StaffSession) {
    return `staff:${staff.staffId}`;
  }
}

export const pastActivityService = new PastActivityService();
