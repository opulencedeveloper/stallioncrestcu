import mongoose, { ClientSession, Types } from "mongoose";
import { accountController } from "../account/controller";
import { AccountType } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { cardService } from "../card/service";
import { checkDepositService } from "../check-deposit/service";
import config from "../config";
import Hold from "../hold/entity";
import { HoldStatus } from "../hold/enum";
import { staffHoldService } from "../hold/staff";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { interestService } from "../interest/service";
import { ledgerService } from "../ledger/service";
import Member from "../member/entity";
import { MemberStatus } from "../member/enum";
import { MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import { memberErasureService, IErasedMember } from "../member-erasure/service";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import { payeeService } from "../payee/service";
import { pendingSignInService } from "../pending-sign-in/service";
import { scheduleService } from "../schedule/service";
import { SessionRevokedReason, SessionSubjectType } from "../session/enum";
import { sessionService } from "../session/service";
import Staff from "../staff/entity";
import { statementService } from "../statement/service";
import { calendarDate } from "../utils/calendar-date";
import { StaffSession } from "../utils/auth";
import { MemberQueryKind, StaffMemberRefusal } from "./enum";
import { StaffMemberRefused } from "./error";
import { IDeleteMemberInput, ILockMemberInput, IMemberSearchPageDto, IRevokeSessionsInput, IStaffAccountDetailsDto, IStaffAccountDto, IStaffMemberDto, IUnlockMemberInput } from "./interface";

// The one answer for a query that is too short or of no known shape (D67).
export const QUERY_HELP = "Type at least 3 letters of a last name, a whole email address or a Member number.";
// Case ignored, as the search index (member/entity.ts).
const COLLATION = { locale: "en", strength: 2 };
const NAME = /^[\p{L}' -]+$/u;

type Answer = (data: unknown) => IStoredAnswer;
type Query = { kind: MemberQueryKind; filter: Record<string, unknown>; maskedEmail?: string };

// What staff can see and do about a member (D67-D73). Nothing here sets a
// balance, a password, an email, a name, two-step sign-in or a Member
// number.
class StaffMemberService {
  // ----- Search (D67) -----

  public async search(staff: StaffSession, text: string, cursor?: string): Promise<IMemberSearchPageDto> {
    const query = this.parse(text);
    if (!query) throw new StaffMemberRefused(StaffMemberRefusal.InvalidQuery, 400, QUERY_HELP, { field: "q" });
    const after = cursor ? this.readCursor(cursor) : null;
    if (cursor && !after) throw new StaffMemberRefused(StaffMemberRefusal.InvalidQuery, 400, "This page of results has expired. Search again.", { field: "cursor" });
    const { pageSize } = config.staff.members;
    // The query and the page are each a condition of their own: either may
    // be an $or (two readings of a name, the rows after the cursor).
    const filter = {
      $and: [
        query.filter,
        { publicId: mongoose.trusted({ $type: "string" as const }) },
        ...(after
          ? [
              {
                $or: [
                  { lastName: mongoose.trusted({ $gt: after[0] }) },
                  { lastName: after[0], firstName: mongoose.trusted({ $gt: after[1] }) },
                  { lastName: after[0], firstName: after[1], publicId: mongoose.trusted({ $gt: after[2] }) },
                ],
              },
            ]
          : []),
      ],
    };
    const found = await Member.find(filter, { firstName: 1, lastName: 1, demoId: 1, publicId: 1, email: 1, status: 1, createdAt: 1 })
      .collation(COLLATION)
      .sort({ lastName: 1, firstName: 1, publicId: 1 })
      .limit(pageSize + 1)
      .lean();
    const page = found.slice(0, pageSize);
    const last = page.at(-1);
    await this.auditRead(staff, AuditAction.StaffMemberSearched, null, {
      kind: query.kind,
      results: page.length,
      ...(query.maskedEmail && { email: query.maskedEmail }),
      ...(after && { nextPage: true }),
    });
    return {
      members: page.map((member) => ({
        id: member.publicId!,
        firstName: member.firstName,
        lastName: member.lastName,
        memberNumber: memberService.memberNumber(member),
        maskedEmail: this.maskEmail(member.email),
        status: member.status,
        joinedOn: calendarDate.of(member.createdAt),
      })),
      nextCursor: found.length > pageSize && last ? this.writeCursor([last.lastName, last.firstName, last.publicId!]) : null,
    };
  }

  // A Member number, an email, or a last name prefix with an optional first
  // name prefix; anything else is null.
  public parse(input: string): Query | null {
    const text = input.trim();
    if (!text || text.length > config.staff.members.maxQueryLength) return null;
    const { oldDemoIdPrefix, demoIdAlphabet, demoIdGroupLength } = config.demo;
    const group = `([${demoIdAlphabet}]{${demoIdGroupLength}})`;
    const [, first, second] = new RegExp(`^${group}-?${group}$`).exec(text.toUpperCase()) ?? [];
    if (first) {
      const number = `${first}-${second}`;
      return { kind: MemberQueryKind.MemberNumber, filter: { demoId: mongoose.trusted({ $in: [number, `${oldDemoIdPrefix}${number}`] }) } };
    }
    if (text.includes("@")) {
      const email = text.toLowerCase();
      if (/\s/.test(email) || email.indexOf("@") < 1 || email.indexOf("@") === email.length - 1) return null;
      return { kind: MemberQueryKind.Email, filter: { email }, maskedEmail: this.maskEmail(email) };
    }
    if (text.includes(",")) {
      const [lastPart, firstPart] = text.split(",", 2);
      const reading = this.nameReading(lastPart.trim(), firstPart.trim());
      return reading && { kind: MemberQueryKind.Name, filter: reading };
    }
    // Without a comma the text is read two ways, and a member matching
    // either is found: the whole text as a last name prefix ("Van der
    // Westhuizen-Okonkwo", Phase 6B task 1a), and the first word as the
    // last name with the rest as a first name ("Sample Av", D67).
    const words = text.split(/\s+/);
    const readings = [this.nameReading(words.join(" "), ""), words.length > 1 ? this.nameReading(words[0], words.slice(1).join(" ")) : null].filter(
      (reading): reading is Record<string, RegExp> => reading !== null,
    );
    if (!readings.length) return null;
    return { kind: MemberQueryKind.Name, filter: readings.length === 1 ? readings[0] : { $or: readings } };
  }

  // A last name prefix of at least 3 letters with an optional first name
  // prefix, as a filter; null when either part isn't a name.
  private nameReading(lastName: string, firstName: string): Record<string, RegExp> | null {
    if (!NAME.test(lastName) || (firstName && !NAME.test(firstName))) return null;
    if ((lastName.match(/\p{L}/gu) ?? []).length < config.staff.members.minNameLetters) return null;
    return {
      lastName: new RegExp(`^${this.escape(lastName)}`, "i"),
      ...(firstName && { firstName: new RegExp(`^${this.escape(firstName)}`, "i") }),
    };
  }

  // ----- Reads (D68) -----

  public async overview(staff: StaffSession, publicId: string): Promise<IStaffMemberDto> {
    const member = await this.member(publicId);
    const [accounts, cards, deposits, schedules, payees, sessions, withMfa] = await Promise.all([
      accountService.listForMember(member.id),
      cardService.list(member.id, false),
      checkDepositService.list(member.id),
      scheduleService.list(member.id),
      payeeService.list(member.id),
      sessionService.listLive(SessionSubjectType.Member, member.id),
      Member.findById(member.id, { "mfa.enabled": 1 }).lean(),
    ]);
    const names = await this.staffNames([...(member.lockedByStaff ? [String(member.lockedByStaff.by)] : [])]);
    await this.auditRead(staff, AuditAction.StaffMemberViewed, member);
    return {
      member: {
        id: member.publicId!,
        firstName: member.firstName,
        lastName: member.lastName,
        memberNumber: memberService.memberNumber(member),
        email: member.email,
        phone: member.phone,
        address: memberService.addressDto(member),
        ...(memberService.identityDto(member) ?? { ssnLast4: null, citizenship: null, employmentStatus: null, occupation: null, eligibility: null }),
        status: member.status,
        joinedOn: calendarDate.of(member.createdAt),
        twoStepOn: Boolean(withMfa?.mfa?.enabled),
        activeSessions: sessions.length,
        lock:
          member.status === MemberStatus.Locked && member.lockedByStaff
            ? { at: member.lockedByStaff.at.toISOString(), by: names.get(String(member.lockedByStaff.by)) ?? null, reason: member.lockedByStaff.reason, note: member.lockedByStaff.note }
            : null,
      },
      accounts: await this.withHolds(accounts),
      cards: [...(cards.current ? [cards.current] : []), ...cards.lost.filter((card) => card.id !== cards.current?.id)].map(({ id, last4, expMonth, expYear, status, lostOn, accountMaskedNumber }) => ({
        id,
        last4,
        expMonth,
        expYear,
        status,
        lostOn,
        accountMaskedNumber,
      })),
      checkDeposits: deposits.deposits,
      schedules,
      payees,
      today: calendarDate.today(),
    };
  }

  public async account(staff: StaffSession, publicId: string, accountId: string): Promise<IStaffAccountDetailsDto> {
    const { member, account } = await this.accountOf(publicId, accountId);
    const [withHolds] = await this.withHolds([account]);
    const interest = account.type === AccountType.Savings ? await interestService.summary(account) : null;
    const statements = (await statementService.list(account)).reverse();
    await this.auditRead(staff, AuditAction.StaffMemberAccountViewed, member, { account: accountService.maskedNumber(account) });
    return {
      member: { id: member.publicId!, firstName: member.firstName, lastName: member.lastName, memberNumber: memberService.memberNumber(member), status: member.status },
      account: withHolds,
      interest,
      statements,
      today: calendarDate.today(),
    };
  }

  // The member's own and their account; any other pair is "not found".
  public async accountOf(publicId: string, accountId: string): Promise<{ member: MemberDocument; account: AccountDocument }> {
    const member = await this.member(publicId);
    const account = await accountService.findForMember(member.id, accountId);
    if (!account) throw this.notFound();
    return { member, account };
  }

  // Every read is audited with who, when and from where (D68). The filter
  // kinds of a history page, never its search text.
  public auditRead(staff: StaffSession, action: AuditAction, member: MemberDocument | null, details: Record<string, unknown> = {}) {
    return auditService.record({
      actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
      action,
      outcome: AuditOutcome.Success,
      target: member ? { type: AuditTargetType.Member, id: member.id } : null,
      sessionId: staff.sessionId,
      details: { ...(member && { memberId: member.publicId }), ...details },
    });
  }

  // ----- Lock, unlock, sign out (D71, D73) -----

  public async lock(staff: StaffSession, publicId: string, body: ILockMemberInput, key: string, answer: Answer): Promise<{ answer: IStoredAnswer; notificationId: string | null; memberId: string | null }> {
    return this.change(staff, "staff-member-lock", publicId, body, key, async (member, session) => {
      if (member.status === MemberStatus.Locked) {
        await this.auditChange(staff, AuditAction.StaffMemberLockUnchanged, member, body.reason, session, { asked: "lock" });
        return { answer: answer({ status: member.status, changed: false, message: "Nothing changed: this member's online banking is already locked." }), notificationId: null, memberId: null };
      }
      if (member.status !== MemberStatus.Active) throw this.notActive();
      const lockedByStaff = { at: new Date(), by: new Types.ObjectId(staff.staffId), reason: body.reason, note: body.note || null };
      const updated = await Member.updateOne(
        { _id: member._id, status: MemberStatus.Active },
        { $set: { status: MemberStatus.Locked, lockedByStaff, passwordReset: null, "mfa.setup": null }, $inc: { securityVersion: 1 } },
        { session },
      );
      if (updated.modifiedCount !== 1) throw this.notActive();
      const ended = await sessionService.revokeAll(SessionSubjectType.Member, member.id, SessionRevokedReason.LockedByStaff, undefined, session);
      await pendingSignInService.dropAll(member.id, session);
      await this.auditChange(staff, AuditAction.StaffMemberLocked, member, body.reason, session, { sessionsEnded: ended });
      const notificationId = await notificationService.notify(
        {
          memberId: member.id,
          kind: NotificationKind.AccessLocked,
          title: "Online banking access locked",
          body: `Your online banking access is locked. Contact ${config.app.shortName}.`,
          link: { type: NotificationLinkType.Security },
          withEmail: true,
        },
        session,
      );
      return { answer: answer({ status: MemberStatus.Locked, changed: true, sessionsEnded: ended }), notificationId, memberId: member.id };
    });
  }

  public async unlock(staff: StaffSession, publicId: string, body: IUnlockMemberInput, key: string, answer: Answer): Promise<{ answer: IStoredAnswer; notificationId: string | null }> {
    return this.change(staff, "staff-member-unlock", publicId, body, key, async (member, session) => {
      if (member.status === MemberStatus.Active) {
        await this.auditChange(staff, AuditAction.StaffMemberLockUnchanged, member, body.reason, session, { asked: "unlock" });
        return { answer: answer({ status: member.status, changed: false, message: "Nothing changed: this member's online banking isn't locked." }), notificationId: null };
      }
      if (member.status !== MemberStatus.Locked) throw this.notActive();
      const updated = await Member.updateOne({ _id: member._id, status: MemberStatus.Locked }, { $set: { status: MemberStatus.Active, lockedByStaff: null } }, { session });
      if (updated.modifiedCount !== 1) throw this.notActive();
      await this.auditChange(staff, AuditAction.StaffMemberUnlocked, member, body.reason, session);
      const notificationId = await notificationService.notify(
        {
          memberId: member.id,
          kind: NotificationKind.AccessUnlocked,
          title: "Online banking access unlocked",
          body: "Your online banking access is unlocked. Sign in again.",
          link: { type: NotificationLinkType.Security },
          withEmail: true,
        },
        session,
      );
      return { answer: answer({ status: MemberStatus.Active, changed: true }), notificationId };
    });
  }

  public async revokeSessions(staff: StaffSession, publicId: string, body: IRevokeSessionsInput, key: string, answer: Answer): Promise<{ answer: IStoredAnswer; notificationId: string | null }> {
    return this.change(staff, "staff-member-revoke", publicId, body, key, async (member, session) => {
      const ended = await sessionService.revokeAll(SessionSubjectType.Member, member.id, SessionRevokedReason.RevokedByStaff, undefined, session);
      await pendingSignInService.dropAll(member.id, session);
      await this.auditChange(staff, AuditAction.StaffMemberSessionsRevoked, member, body.reason, session, { sessionsEnded: ended });
      // Nothing ended, nothing to tell (D73): a second press sends no
      // second email.
      const notificationId =
        ended > 0
          ? await notificationService.notify(
              {
                memberId: member.id,
                kind: NotificationKind.SignedOutByStaff,
                title: `Signed out of all devices by ${config.app.shortName}`,
                body: `You were signed out of all devices by ${config.app.shortName}. You can sign in again.`,
                link: { type: NotificationLinkType.Security },
                withEmail: true,
              },
              session,
            )
          : null;
      return { answer: answer({ sessionsEnded: ended }), notificationId };
    });
  }

  // ----- Delete (owner, 2026-12-26) -----

  // At once and for good, whatever is in their accounts or under way: see
  // memberErasureService for what goes. The one record of it says who
  // deleted a member, when and why, never whom.
  public async remove(staff: StaffSession, publicId: string, body: IDeleteMemberInput, key: string, answer: Answer): Promise<{ answer: IStoredAnswer; erased?: IErasedMember }> {
    return this.change(staff, "staff-member-delete", publicId, body, key, async (member, session) => {
      const erased = await memberErasureService.eraseIn(member, session);
      await auditService.record(
        { actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role }, action: AuditAction.StaffMemberDeleted, outcome: AuditOutcome.Success, target: null, sessionId: staff.sessionId, reason: body.reason },
        session,
      );
      return { answer: answer({ changed: true }), erased };
    });
  }

  // After the lock commits: a session made by a sign-in that read the
  // member just before the lock is ended here (D71).
  public async sweepSessions(memberId: string) {
    await sessionService.revokeAll(SessionSubjectType.Member, memberId, SessionRevokedReason.LockedByStaff);
  }

  // The target is the member when one has that public id (AUD-001): a
  // made-up id has none.
  public async auditRefusal(staff: StaffSession, action: AuditAction, publicId: string, reason: string, details: Record<string, unknown> = {}) {
    const member = typeof publicId === "string" && publicId && publicId.length <= 64 ? await Member.findOne({ publicId }, { _id: 1 }).lean() : null;
    return auditService.record({
      actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
      action,
      outcome: AuditOutcome.Failure,
      target: member ? { type: AuditTargetType.Member, id: String(member._id) } : null,
      sessionId: staff.sessionId,
      reason,
      // Never an empty object: the stored record would lose it (hash).
      details: publicId || Object.keys(details).length ? { ...(publicId && { memberId: publicId.slice(0, 64) }), ...details } : null,
    });
  }

  private async change<T extends { answer: IStoredAnswer }>(
    staff: StaffSession,
    kind: string,
    publicId: string,
    body: object,
    key: string,
    work: (member: MemberDocument, session: ClientSession) => Promise<T>,
  ): Promise<T | { answer: IStoredAnswer; notificationId: null; memberId: null }> {
    return ledgerService.transaction(async (session) => {
      const scope = `staff:${staff.staffId}`;
      const requestHash = idempotencyService.requestHash(kind, { publicId, ...body });
      const stored = await idempotencyService.find(scope, key, session);
      if (stored) {
        if (stored.requestHash !== requestHash) throw new StaffMemberRefused(StaffMemberRefusal.KeyMismatch, 422, "This request was already used for something else. Nothing changed.");
        return { answer: { status: stored.responseStatus, body: stored.responseBody }, notificationId: null, memberId: null };
      }
      const member = await memberService.findByPublicId(publicId, session);
      if (!member) throw this.notFound();
      const result = await work(member, session);
      await idempotencyService.store(scope, key, requestHash, result.answer, session);
      return result;
    });
  }

  private auditChange(staff: StaffSession, action: AuditAction, member: MemberDocument, reason: string, session: ClientSession, details: Record<string, unknown> = {}) {
    return auditService.record(
      {
        actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
        action,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.Member, id: member.id },
        sessionId: staff.sessionId,
        reason,
        details: { memberId: member.publicId, ...details },
      },
      session,
    );
  }

  private async withHolds(accounts: AccountDocument[]): Promise<IStaffAccountDto[]> {
    const holds = await Hold.find({ accountId: mongoose.trusted({ $in: accounts.map(({ _id }) => _id) }), status: HoldStatus.Active }).sort({ createdAt: 1, _id: 1 }).lean();
    const names = await this.staffNames(holds.filter((hold) => hold.placedBy.type === AuditActorType.Staff && hold.placedBy.id).map((hold) => hold.placedBy.id!));
    return Promise.all(
      accounts.map(async (account) => ({
        ...accountController.toDto(account),
        holds: await Promise.all(holds.filter((hold) => String(hold.accountId) === account.id).map((hold) => staffHoldService.dto(hold, account, names))),
      })),
    );
  }

  private async staffNames(ids: string[]): Promise<Map<string, string>> {
    const valid = [...new Set(ids)].filter((id) => mongoose.isValidObjectId(id));
    const found = valid.length ? await Staff.find({ _id: mongoose.trusted({ $in: valid }) }, { name: 1 }).lean() : [];
    return new Map(found.map((staff) => [String(staff._id), staffHoldService.shortName(staff.name)]));
  }

  private async member(publicId: string): Promise<MemberDocument> {
    const member = await memberService.findByPublicId(publicId);
    if (!member) throw this.notFound();
    return member;
  }

  // "j•••@example.com", as everywhere (D48).
  private maskEmail(email: string) {
    const at = email.lastIndexOf("@");
    return at < 1 ? "•••" : `${email.slice(0, 1)}•••${email.slice(at)}`;
  }

  private escape(text: string) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  private writeCursor(values: [string, string, string]) {
    return Buffer.from(JSON.stringify(values)).toString("base64url");
  }

  private readCursor(cursor: string): [string, string, string] | null {
    try {
      const values = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
      return Array.isArray(values) && values.length === 3 && values.every((value) => typeof value === "string") ? (values as [string, string, string]) : null;
    } catch {
      return null;
    }
  }

  private notFound() {
    return new StaffMemberRefused(StaffMemberRefusal.NotFound, 404, "We couldn't find that.");
  }

  private notActive() {
    return new StaffMemberRefused(StaffMemberRefusal.MemberNotActive, 409, "This member's online banking can't be changed now: the membership isn't active. Nothing changed.");
  }
}

export const staffMemberService = new StaffMemberService();
