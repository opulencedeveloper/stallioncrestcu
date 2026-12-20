import mongoose, { ClientSession } from "mongoose";
import { formatLongDate } from "../../../utils/date";
import { formatCents } from "../../../utils/money";
import { AccountStatus, AccountType } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { CheckDeposit } from "../check-deposit/entity";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import config from "../config";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { JobName } from "../job/enum";
import { LedgerErrorCode } from "../ledger/enum";
import { LedgerError } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import { MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import Member from "../member/entity";
import Staff from "../staff/entity";
import { calendarDate } from "../utils/calendar-date";
import { StaffSession } from "../utils/auth";
import { Transfer } from "../transfer/entity";
import { TransferKind } from "../transfer/enum";
import { transferRules } from "../transfer/rules";
import { holdPlacedText } from "./constant";
import Hold from "./entity";
import { HoldReason, HoldStatus, StaffHoldRefusal } from "./enum";
import { StaffHoldRefused } from "./error";
import { holdService } from "./service";
import { HoldDocument, IHold, IPlaceStaffHoldInput, IReleaseHoldInput, IStaffHoldDto } from "./interface";

// Holds staff may end: their own, and a check deposit's early (Q18, D70).
// A transfer's hold ends only with its transfer's steps.
const RELEASABLE = [HoldReason.Staff, HoldReason.CheckDeposit];
const HOLDABLE = [AccountType.Checking, AccountType.Savings];

type Answer = (data: unknown) => IStoredAnswer;

// Staff holds and their release (D69, D70). Every change is one
// transaction with its audit record, notification and stored answer.
class StaffHoldService {
  public async place(staff: StaffSession, memberPublicId: string, body: IPlaceStaffHoldInput, key: string, answer: Answer): Promise<{ answer: IStoredAnswer; notificationId: string | null }> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("staff-hold-place", { memberPublicId, ...body });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return { answer: earlier, notificationId: null };

      const member = await this.member(memberPublicId, session);
      const account = (await accountService.listForMember(member.id, session)).find(({ publicId }) => publicId === body.accountId);
      if (!account) throw new StaffHoldRefused(StaffHoldRefusal.AccountNotHoldable, 404, "We couldn't find that account.", { field: "accountId" });
      if (!HOLDABLE.includes(account.type) || account.status !== AccountStatus.Open) {
        throw new StaffHoldRefused(StaffHoldRefusal.AccountNotHoldable, 422, "A hold can be placed only on an open checking or savings account.", { field: "accountId" });
      }
      this.checkUntil(body.until);
      const availableCents = account.balanceCents - account.holdsCents;
      if (body.amountCents > availableCents) throw this.notEnough(availableCents);

      const by = { type: AuditActorType.Staff, id: staff.staffId };
      let hold: HoldDocument;
      try {
        hold = await holdService.place(
          { accountId: account.id, amountCents: body.amountCents, reason: HoldReason.Staff, staffReason: body.reason, placedBy: by, note: body.note || undefined, releaseOn: body.until || undefined },
          session,
          { role: staff.role, sessionId: staff.sessionId, reason: body.reason, details: { account: accountService.maskedNumber(account), until: body.until || null } },
        );
      } catch (error) {
        // Checked again by the account's own update (§4 rule 5).
        if (error instanceof LedgerError && error.code === LedgerErrorCode.InsufficientFunds) throw this.notEnough(availableCents);
        throw error;
      }
      const notificationId = await notificationService.notify(
        {
          memberId: member.id,
          kind: NotificationKind.HoldPlaced,
          title: "Money on hold",
          body: holdPlacedText(formatCents(body.amountCents), this.nameOf(account), body.reason, body.until ? `Until ${formatLongDate(body.until)}.` : "Until it's released."),
          link: { type: NotificationLinkType.Account, id: account.publicId! },
          withEmail: true,
        },
        session,
      );
      const result = answer({ hold: await this.dto(hold, account), availableCents: availableCents - body.amountCents });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return { answer: result, notificationId };
    });
  }

  public async release(staff: StaffSession, memberPublicId: string, holdPublicId: string, body: IReleaseHoldInput, key: string, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("staff-hold-release", { memberPublicId, holdPublicId, ...body });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return earlier;

      const member = await this.member(memberPublicId, session);
      const found = await Hold.findOne({ publicId: holdPublicId }, null, { session });
      const account = found && (await accountService.findById(found.accountId, session));
      if (!found || !account || String(account.memberId) !== member.id) throw new StaffHoldRefused(StaffHoldRefusal.HoldNotActive, 404, "We couldn't find that hold.");
      if (!RELEASABLE.includes(found.reason)) {
        throw new StaffHoldRefused(StaffHoldRefusal.HoldNotReleasable, 409, "This hold ends with its transfer. Staff can't release it.");
      }
      if (found.status !== HoldStatus.Active) throw this.notActive();
      const isEarly = found.reason === HoldReason.CheckDeposit;
      const released = await holdService.release(found.id, { type: AuditActorType.Staff, id: staff.staffId }, session, found.relatedId ? String(found.relatedId) : null, {
        action: isEarly ? AuditAction.HoldReleasedEarly : AuditAction.HoldReleased,
        role: staff.role,
        sessionId: staff.sessionId,
        reason: body.reason,
        details: { account: accountService.maskedNumber(account), ...(isEarly && { releaseOn: found.releaseOn }) },
        set: { releaseReason: body.reason, ...(body.note && { releaseNote: body.note }) },
      });
      if (!released) throw this.notActive();
      await notificationService.notify(
        isEarly
          ? {
              memberId: member.id,
              kind: NotificationKind.FundsAvailableEarly,
              title: "Funds available early",
              body: `${formatCents(released.amountCents)} of your check deposit to your ${this.nameOf(account)} is available now, earlier than planned.`,
              link: { type: NotificationLinkType.Account, id: account.publicId! },
            }
          : {
              memberId: member.id,
              kind: NotificationKind.HoldReleased,
              title: "Hold released",
              body: `The hold of ${formatCents(released.amountCents)} on your ${this.nameOf(account)} was released. The money is available again.`,
              link: { type: NotificationLinkType.Account, id: account.publicId! },
            },
        session,
      );
      const after = (await accountService.findById(account._id, session))!;
      const result = answer({ hold: await this.dto(released, after), availableCents: after.balanceCents - after.holdsCents });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return result;
    });
  }

  // Staff holds whose until date has come (hold-release, D70).
  public async dueReleases(now: Date): Promise<string[]> {
    const found = await Hold.find({ reason: HoldReason.Staff, status: HoldStatus.Active, releaseOn: mongoose.trusted({ $lte: calendarDate.of(now) }) }, { _id: 1 })
      .sort({ _id: 1 })
      .lean();
    return found.map(({ _id }) => String(_id));
  }

  // One staff hold on its until date. Its own state is the guard: released
  // by staff a moment before, it is simply not there any more.
  public async releaseOnDate(id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const hold = await Hold.findOne({ _id: id, reason: HoldReason.Staff, status: HoldStatus.Active }, null, { session }).lean();
      if (!hold?.releaseOn || calendarDate.of(clock.now()) < hold.releaseOn) return false;
      const released = await holdService.release(id, { type: AuditActorType.Job, id: JobName.HoldRelease }, session, null, { details: { key: `hold-release:${id}`, releaseOn: hold.releaseOn } });
      if (!released) return false;
      const account = (await accountService.findById(released.accountId, session))!;
      await notificationService.notify(
        {
          memberId: String(account.memberId),
          kind: NotificationKind.HoldReleased,
          title: "Hold released",
          body: `The hold of ${formatCents(released.amountCents)} on your ${this.nameOf(account)} ended today. The money is available again.`,
          link: { type: NotificationLinkType.Account, id: account.publicId! },
        },
        session,
      );
      return true;
    });
  }

  // Every refused request by a signed-in staff member (Phase 6A task 6);
  // requests over a rate limit aren't recorded (D45).
  // The target is the member when one has that public id (AUD-001): a
  // made-up id has none.
  public async auditRefusal(staff: StaffSession, memberPublicId: string, reason: StaffHoldRefusal, details: Record<string, unknown> = {}) {
    const member = typeof memberPublicId === "string" && memberPublicId.length <= 64 ? await Member.findOne({ publicId: memberPublicId }, { _id: 1 }).lean() : null;
    return auditService.record({
      actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
      action: AuditAction.HoldRefused,
      outcome: AuditOutcome.Failure,
      target: member ? { type: AuditTargetType.Member, id: String(member._id) } : null,
      sessionId: staff.sessionId,
      reason,
      // Never an empty object: the stored record would lose it, and its hash
      // would no longer match.
      details: { memberId: memberPublicId.slice(0, 64), ...details },
    });
  }

  // As staff see a hold (D68): never a database id.
  public async dto(hold: Pick<IHold, "publicId" | "reason" | "status" | "amountCents" | "releaseOn" | "staffReason" | "note" | "placedBy" | "createdAt" | "endedAt" | "relatedId">, account: Pick<AccountDocument, "publicId">, names?: Map<string, string>): Promise<IStaffHoldDto> {
    const staffName = async (id: string | null) => {
      if (!id) return null;
      if (names?.has(id)) return names.get(id)!;
      const found = mongoose.isValidObjectId(id) ? await Staff.findById(id, { name: 1 }).lean() : null;
      return found ? this.shortName(found.name) : null;
    };
    const isStaff = hold.reason === HoldReason.Staff;
    const related = hold.relatedId && mongoose.isValidObjectId(hold.relatedId) ? hold.relatedId : null;
    const deposit = hold.reason === HoldReason.CheckDeposit && related ? await CheckDeposit.findById(related, { secondReleaseOn: 1 }).lean() : null;
    const transfer = hold.reason === HoldReason.AchPending && related ? await Transfer.findById(related, { kind: 1 }).lean() : null;
    return {
      id: hold.publicId ?? null,
      accountId: account.publicId!,
      kind: hold.reason,
      fromOtherBank: transfer?.kind === TransferKind.ExternalIn,
      collectsOn: deposit?.secondReleaseOn ?? null,
      status: hold.status,
      amountCents: hold.amountCents,
      releaseOn: hold.releaseOn,
      releasable: hold.status === HoldStatus.Active && Boolean(hold.publicId) && RELEASABLE.includes(hold.reason),
      staffReason: isStaff ? (hold.staffReason ?? null) : null,
      note: isStaff ? hold.note : null,
      placedBy: isStaff && hold.placedBy.type === AuditActorType.Staff ? await staffName(hold.placedBy.id) : null,
      placedAt: hold.createdAt.toISOString(),
      endedAt: hold.endedAt ? hold.endedAt.toISOString() : null,
    };
  }

  // "Sam T.": what staff see of each other.
  public shortName(name: string) {
    const [first = "", ...rest] = name.trim().split(/\s+/);
    const last = rest.at(-1);
    return last ? `${first} ${last[0].toUpperCase()}.` : first;
  }

  private async earlier(scope: string, key: string, requestHash: string, session: ClientSession) {
    const stored = await idempotencyService.find(scope, key, session);
    if (!stored) return null;
    if (stored.requestHash !== requestHash) throw new StaffHoldRefused(StaffHoldRefusal.KeyMismatch, 422, "This request was already used for something else. Nothing changed.");
    return { status: stored.responseStatus, body: stored.responseBody };
  }

  private async member(publicId: string, session: ClientSession): Promise<MemberDocument> {
    const member = await memberService.findByPublicId(publicId, session);
    if (!member) throw new StaffHoldRefused(StaffHoldRefusal.InvalidRequest, 404, "We couldn't find that.");
    return member;
  }

  // From tomorrow to 90 calendar days ahead, New York dates (D69).
  private checkUntil(until: string | null | undefined) {
    if (!until) return;
    const today = calendarDate.today();
    const last = calendarDate.addDays(today, config.staff.holds.maxUntilDays);
    if (!calendarDate.isValid(until) || until <= today || until > last) {
      throw new StaffHoldRefused(StaffHoldRefusal.InvalidRequest, 400, `Choose a date from ${formatLongDate(calendarDate.addDays(today, 1))} to ${formatLongDate(last)}, or none.`, { field: "until" });
    }
  }

  private notEnough(availableCents: number) {
    return new StaffHoldRefused(StaffHoldRefusal.InsufficientFunds, 422, `Only ${formatCents(Math.max(0, availableCents))} is available to hold. Nothing changed.`, {
      field: "amountCents",
      availableCents: Math.max(0, availableCents),
    });
  }

  private notActive() {
    return new StaffHoldRefused(StaffHoldRefusal.HoldNotActive, 409, "This hold has already ended. Nothing changed.");
  }

  private nameOf(account: AccountDocument) {
    return transferRules.nameOf(account);
  }

  private scope(staff: StaffSession) {
    return `staff:${staff.staffId}`;
  }
}

export const staffHoldService = new StaffHoldService();
