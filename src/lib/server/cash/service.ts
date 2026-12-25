import mongoose, { ClientSession, Types } from "mongoose";
import { formatCents } from "../../../utils/money";
import { AccountStatus, AccountType, GlCode } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import config from "../config";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { Journal } from "../ledger/entity";
import { EntrySide, JournalType, LedgerErrorCode } from "../ledger/enum";
import { LedgerError } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import Member from "../member/entity";
import { MemberStatus } from "../member/enum";
import { MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import Staff from "../staff/entity";
import { Permission } from "../staff/enum";
import { staffService } from "../staff/service";
import { StaffSession } from "../utils/auth";
import { calendarDate } from "../utils/calendar-date";
import { CashDay, CashRequest } from "./entity";
import { CashDirection, CashRefusal, CashStatus, CashView } from "./enum";
import { CashRefused } from "./error";
import { CashRequestDocument, IApproveCashInput, ICashListQuery, ICashRequest, ICashRequestDto, IPostCashInput, IRejectCashInput } from "./interface";

type Answer = (data: unknown) => IStoredAnswer;

// Only the member's own open checking and savings (D104).
const CASH_ACCOUNTS: readonly AccountType[] = [AccountType.Checking, AccountType.Savings];

const DIRECTION_WORDS: Record<CashDirection, { journal: JournalType; memo: string; done: string; verb: string }> = {
  [CashDirection.Deposit]: { journal: JournalType.CashDeposit, memo: "Cash deposit", done: "deposited in cash to", verb: "deposited" },
  [CashDirection.Withdrawal]: { journal: JournalType.CashWithdrawal, memo: "Cash withdrawal", done: "withdrawn in cash from", verb: "withdrawn" },
};

// Cash deposits and withdrawals at the counter (D104-D108): under the
// threshold for the day they post at once; at or over it a Manager who
// isn't the requester approves. Every change is one transaction with its
// audit record, notification and stored answer, the way reversals do it.
class CashService {
  // ----- Post, or ask a Manager -----

  public async post(staff: StaffSession, body: IPostCashInput, key: string, answer: { posted: Answer; pending: Answer }): Promise<{ answer: IStoredAnswer; notificationId: string | null }> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("cash-post", body);
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return { answer: earlier, notificationId: null };

      const me = await this.liveStaff(staff, Permission.CashPost, session);
      const member = await this.member(body.member, session);
      const account = await this.account(member, body.accountId, session);
      this.checkMember(member, body.direction);
      const today = calendarDate.today();
      const day = await CashDay.findOne({ memberId: member._id, date: today }, null, { session }).lean();
      const postedBefore = this.postedOf(day, body.direction);
      this.checkLimit(postedBefore, body.amountCents, body.direction);
      if (body.direction === CashDirection.Withdrawal) this.checkAvailable(account, body.amountCents);
      const needsSecond = this.needsSecond(postedBefore, body.amountCents, body.direction);

      const now = new Date();
      const [request] = await CashRequest.create(
        [
          {
            memberId: member._id,
            accountId: account._id,
            direction: body.direction,
            amountCents: body.amountCents,
            note: body.note || null,
            idChecked: body.direction === CashDirection.Withdrawal ? true : null,
            requestedBy: { staffId: new Types.ObjectId(staff.staffId), role: me.role },
            requestedAt: now,
            requestedOn: today,
            postedBeforeCents: postedBefore,
            requiresSecondApprover: needsSecond,
            status: CashStatus.Pending,
          },
        ],
        { session },
      );

      if (needsSecond) {
        await this.audit(staff, AuditAction.CashRequested, request, account, null, session);
        const result = answer.pending({ request: await this.dto(request, staff, session) });
        await idempotencyService.store(scope, key, requestHash, result, session);
        return { answer: result, notificationId: null };
      }

      const { notificationId } = await this.postJournal(request, member, account, day, staff, session);
      const posted = await this.markPosted(request, account, today, null, null, session);
      await this.audit(staff, AuditAction.CashPosted, posted, account, null, session);
      const result = answer.posted({ request: await this.dto(posted, staff, session), availableCents: await this.availableNow(account._id, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return { answer: result, notificationId };
    });
  }

  // ----- A Manager who isn't the requester -----

  public async approve(staff: StaffSession, publicId: string, body: IApproveCashInput, key: string, answer: Answer): Promise<{ answer: IStoredAnswer; notificationId: string | null }> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("cash-approve", { publicId, ...body });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return { answer: earlier, notificationId: null };

      const request = await this.findRequest(publicId, session);
      if (String(request.requestedBy.staffId) === staff.staffId) {
        throw new CashRefused(CashRefusal.RequesterCannotApprove, 403, "You asked for this, so another Manager must approve it.", { request: request.publicId });
      }
      const me = await this.liveStaff(staff, Permission.CashApprove, session);
      if (request.status !== CashStatus.Pending) throw this.notPending(request);
      // Everything again, as it is now (D107).
      const member = await this.memberById(request.memberId, session);
      const account = await this.accountById(member, request.accountId, session);
      this.checkMember(member, request.direction);
      const today = calendarDate.today();
      const day = await CashDay.findOne({ memberId: member._id, date: today }, null, { session }).lean();
      this.checkLimit(this.postedOf(day, request.direction), request.amountCents, request.direction);
      if (request.direction === CashDirection.Withdrawal) this.checkAvailable(account, request.amountCents);

      const { notificationId } = await this.postJournal(request, member, account, day, staff, session);
      const posted = await this.markPosted(request, account, today, { staffId: new Types.ObjectId(staff.staffId), role: me.role }, body.note || null, session);
      await this.audit(staff, AuditAction.CashApproved, posted, account, null, session);
      const result = answer({ request: await this.dto(posted, staff, session), availableCents: await this.availableNow(account._id, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return { answer: result, notificationId };
    });
  }

  public async reject(staff: StaffSession, publicId: string, body: IRejectCashInput, key: string, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("cash-reject", { publicId, ...body });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return earlier;

      const request = await this.findRequest(publicId, session);
      const me = await this.liveStaff(staff, Permission.CashApprove, session);
      if (request.status !== CashStatus.Pending) throw this.notPending(request);
      const now = new Date();
      const done = await CashRequest.updateOne(
        { _id: request._id, status: CashStatus.Pending, revision: request.revision },
        { $set: { status: CashStatus.Rejected, rejectedBy: { staffId: new Types.ObjectId(staff.staffId), role: me.role }, rejectReason: body.reason, rejectNote: body.note || null, decidedAt: now }, $inc: { revision: 1 } },
        { session },
      );
      if (!done.modifiedCount) throw this.notPending(request);
      const after = (await CashRequest.findById(request._id, null, { session }))!;
      await this.audit(staff, AuditAction.CashRejected, after, null, body.reason, session);
      const result = answer({ request: await this.dto(after, staff, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return result;
    });
  }

  // The requester only, while it is pending.
  public async cancel(staff: StaffSession, publicId: string, key: string, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("cash-cancel", { publicId });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return earlier;

      const request = await this.findRequest(publicId, session);
      if (String(request.requestedBy.staffId) !== staff.staffId) {
        throw new CashRefused(CashRefusal.NotRequester, 403, "Only the staff member who asked for this can cancel it.", { request: request.publicId });
      }
      await this.liveStaff(staff, Permission.CashPost, session);
      if (request.status !== CashStatus.Pending) throw this.notPending(request);
      const now = new Date();
      const done = await CashRequest.updateOne(
        { _id: request._id, status: CashStatus.Pending, revision: request.revision },
        { $set: { status: CashStatus.Cancelled, cancelledAt: now, decidedAt: now }, $inc: { revision: 1 } },
        { session },
      );
      if (!done.modifiedCount) throw this.notPending(request);
      const after = (await CashRequest.findById(request._id, null, { session }))!;
      await this.audit(staff, AuditAction.CashCancelled, after, null, null, session);
      const result = answer({ request: await this.dto(after, staff, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return result;
    });
  }

  // ----- Reads -----

  // What the form needs (D108): the member's open checking and savings with
  // their available balances, and the cash already posted today both ways.
  // Takes no amount; the server judges again when it is sent.
  public async quote(staff: StaffSession, memberPublicId: string) {
    const member = await memberService.findByPublicId(memberPublicId);
    if (!member) throw this.notFound();
    const accounts = (await accountService.listForMember(member.id)).filter((account) => CASH_ACCOUNTS.includes(account.type) && account.status === AccountStatus.Open);
    const day = await CashDay.findOne({ memberId: member._id, date: calendarDate.today() }).lean();
    await this.auditRead(staff, AuditAction.CashQuoted, { type: AuditTargetType.Member, id: member.id }, { member: member.publicId });
    const { deposit, withdrawal } = config.staff.cash;
    return {
      member: { id: member.publicId!, name: `${member.firstName} ${member.lastName}`, status: member.status },
      accounts: accounts.map((account) => ({ id: account.publicId!, type: account.type, masked: accountService.maskedNumber(account), availableCents: account.balanceCents - account.holdsCents })),
      today: { depositedCents: day?.depositedCents ?? 0, withdrawnCents: day?.withdrawnCents ?? 0 },
      // Each direction's own (owner, 2026-12-25: deposits have none).
      limits: { [CashDirection.Deposit]: deposit, [CashDirection.Withdrawal]: withdrawal },
      approver: staffService.can(staff.role, Permission.CashApprove),
    };
  }

  public async list(staff: StaffSession, { view, cursor }: ICashListQuery) {
    const approves = staffService.can(staff.role, Permission.CashApprove);
    if (view !== CashView.Mine && !approves) throw new CashRefused(CashRefusal.ViewNotAllowed, 403, "Your role doesn't allow this.", { view });
    const { pageSize } = config.staff.cash;
    const oldestFirst = view === CashView.Queue;
    const mine = { "requestedBy.staffId": new Types.ObjectId(staff.staffId) };
    const filter: Record<string, unknown> = {
      ...(view === CashView.Mine && mine),
      ...(view === CashView.Queue && { status: CashStatus.Pending }),
    };
    const after = cursor ? await CashRequest.findOne({ publicId: cursor }, { _id: 1 }).lean() : null;
    if (cursor && !after) throw new CashRefused(CashRefusal.InvalidRequest, 400, "This page of requests has expired. Open the list again.", { field: "cursor" });
    const found = await CashRequest.find({ ...filter, ...(after && { _id: mongoose.trusted(oldestFirst ? { $gt: after._id } : { $lt: after._id }) }) })
      .sort({ _id: oldestFirst ? 1 : -1 })
      .limit(pageSize + 1);
    const page = found.slice(0, pageSize);
    const count = await CashRequest.countDocuments(filter);
    const waiting = approves ? await CashRequest.countDocuments({ status: CashStatus.Pending }) : null;
    // Today's postings (D110): a teller's own, everyone's for Managers.
    const totals = { depositedCents: 0, withdrawnCents: 0 };
    const today = await CashRequest.find({ status: CashStatus.Posted, postedOn: calendarDate.today(), ...(!approves && mine) }, { direction: 1, amountCents: 1 }).lean();
    for (const each of today) totals[each.direction === CashDirection.Deposit ? "depositedCents" : "withdrawnCents"] += each.amountCents;
    // The list a staff member opened is theirs to see: they are its target.
    await this.auditRead(staff, AuditAction.CashListed, { type: AuditTargetType.Staff, id: staff.staffId }, { view, results: page.length, ...(cursor && { nextPage: true }) });
    return {
      requests: await Promise.all(page.map((request) => this.dto(request, staff))),
      count,
      waiting,
      today: { ...totals, differenceCents: totals.depositedCents - totals.withdrawnCents, scope: approves ? "everyone" : "mine" },
      nextCursor: found.length > pageSize ? page.at(-1)!.publicId : null,
    };
  }

  public async get(staff: StaffSession, publicId: string) {
    const request = await this.findRequest(publicId);
    // A teller sees only their own requests; Managers see all.
    if (String(request.requestedBy.staffId) !== staff.staffId && !staffService.can(staff.role, Permission.CashApprove)) throw this.notFound();
    const account = (await accountService.findById(request.accountId))!;
    await this.auditRead(staff, AuditAction.CashViewed, { type: AuditTargetType.CashRequest, id: String(request._id) }, { request: request.publicId });
    const availableNow = account.balanceCents - account.holdsCents;
    const sign = request.direction === CashDirection.Deposit ? 1 : -1;
    // Posted: what it did; otherwise what it would do now.
    const before = request.status === CashStatus.Posted ? (request.availableBeforeCents ?? availableNow) : availableNow;
    return {
      request: await this.dto(request, staff),
      effect: { availableBeforeCents: before, availableAfterCents: before + sign * request.amountCents, accountStatus: account.status },
    };
  }

  // Every refused request by a signed-in staff member; requests over a rate
  // limit aren't recorded (D45). The target is the request or the member
  // when one exists (AUD-001).
  public async auditRefusal(staff: StaffSession, reason: CashRefusal, details: Record<string, unknown> = {}) {
    return auditService.record({
      actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
      action: AuditAction.CashRefused,
      outcome: AuditOutcome.Failure,
      target: await this.refusalTarget(staff, details),
      sessionId: staff.sessionId,
      reason,
      details: { ...this.clip(details), at: details.at ?? "cash" },
    });
  }

  // ----- Posting -----

  // The journal, the day's record and the member's notification, in the
  // caller's transaction (D105, D106, D109).
  private async postJournal(request: CashRequestDocument, member: MemberDocument, account: AccountDocument, day: { depositedCents: number; withdrawnCents: number; postings: number } | null, staff: StaffSession, session: ClientSession) {
    const words = DIRECTION_WORDS[request.direction];
    const cashId = await accountService.internalId(GlCode.TellerCash, session);
    const memberSide = request.direction === CashDirection.Deposit ? EntrySide.Credit : EntrySide.Debit;
    const cashSide = memberSide === EntrySide.Credit ? EntrySide.Debit : EntrySide.Credit;
    try {
      await ledgerService.post(
        {
          type: words.journal,
          memo: words.memo,
          initiator: { type: AuditActorType.Staff, id: staff.staffId },
          idempotencyKey: `cash:${request._id}`,
          relatedId: String(request._id),
          entries: [
            { accountId: cashId, side: cashSide, amountCents: request.amountCents },
            { accountId: String(account._id), side: memberSide, amountCents: request.amountCents, description: words.memo },
          ],
        },
        session,
      );
    } catch (error) {
      if (error instanceof LedgerError && error.code === LedgerErrorCode.InsufficientFunds) throw this.notEnough(account.balanceCents - account.holdsCents);
      if (error instanceof LedgerError && error.code === LedgerErrorCode.AccountNotOpen) throw this.notOpen();
      throw error;
    }
    await this.countDay(member._id, calendarDate.today(), request.direction, request.amountCents, day, session);
    const journal = (await Journal.findOne({ idempotencyKey: `cash:${request._id}` }, { _id: 1 }, { session }).lean())!;
    request.journalId = journal._id;
    const notificationId = await notificationService.notify(
      {
        memberId: member.id,
        kind: request.direction === CashDirection.Deposit ? NotificationKind.CashDeposit : NotificationKind.CashWithdrawal,
        title: words.memo,
        body: `${formatCents(request.amountCents)} was ${words.done} your ${account.type} ${accountService.maskedNumber(account)}.`,
        link: { type: NotificationLinkType.Account, id: account.publicId! },
        journalId: String(journal._id),
        withEmail: true,
      },
      session,
    );
    return { notificationId };
  }

  // The day's record, changed only if it still holds what was read: two
  // postings at once write the same document and one starts over (D106).
  private async countDay(memberId: Types.ObjectId, date: string, direction: CashDirection, amountCents: number, read: { depositedCents: number; withdrawnCents: number; postings: number } | null, session: ClientSession) {
    const field = direction === CashDirection.Deposit ? "depositedCents" : "withdrawnCents";
    if (!read) {
      try {
        await CashDay.create([{ memberId, date, depositedCents: 0, withdrawnCents: 0, postings: 1, [field]: amountCents }], { session });
      } catch (error) {
        if ((error as { code?: number }).code === 11000) throw new LedgerError(LedgerErrorCode.VersionConflict, "Another cash posting for this member and day was written first");
        throw error;
      }
      return;
    }
    const done = await CashDay.updateOne(
      { memberId, date, depositedCents: read.depositedCents, withdrawnCents: read.withdrawnCents, postings: read.postings },
      { $inc: { [field]: amountCents, postings: 1 } },
      { session },
    );
    if (!done.modifiedCount) throw new LedgerError(LedgerErrorCode.VersionConflict, "Another cash posting for this member and day was written first");
  }

  private async markPosted(request: CashRequestDocument, account: AccountDocument, today: string, approvedBy: { staffId: Types.ObjectId; role: string } | null, approvalNote: string | null, session: ClientSession) {
    const done = await CashRequest.updateOne(
      { _id: request._id, status: CashStatus.Pending, revision: request.revision },
      {
        $set: {
          status: CashStatus.Posted,
          journalId: request.journalId,
          postedOn: today,
          decidedAt: new Date(),
          availableBeforeCents: account.balanceCents - account.holdsCents,
          ...(approvedBy && { approvedBy, approvalNote }),
        },
        $inc: { revision: 1 },
      },
      { session },
    );
    if (!done.modifiedCount) throw this.notPending(request);
    return (await CashRequest.findById(request._id, null, { session }))!;
  }

  // ----- Checks -----

  private checkMember(member: MemberDocument, direction: CashDirection) {
    if (member.status === MemberStatus.Locked) {
      if (direction === CashDirection.Withdrawal) throw new CashRefused(CashRefusal.MemberLocked, 409, "This member's online banking is locked, so cash can't be withdrawn. A deposit is possible.");
      return;
    }
    if (member.status !== MemberStatus.Active) throw new CashRefused(CashRefusal.MemberNotActive, 409, "This membership isn't open, so no cash can be deposited or withdrawn.");
  }

  private checkLimit(postedBefore: number, amountCents: number, direction: CashDirection) {
    const { perDayCents } = config.staff.cash[direction];
    if (postedBefore + amountCents <= perDayCents) return;
    const left = Math.max(0, perDayCents - postedBefore);
    throw new CashRefused(CashRefusal.OverDailyLimit, 422, "That amount is too large. Nothing moved.", { field: "amountCents", leftCents: left });
  }

  // At or over the direction's threshold for the day, counting this one, a
  // Manager who isn't the requester approves (D106). Deposits have none
  // (owner, 2026-12-25).
  private needsSecond(postedBefore: number, amountCents: number, direction: CashDirection) {
    const from = config.staff.cash[direction].secondApproverFromCents;
    return from !== null && postedBefore + amountCents >= from;
  }

  // At most the available balance, every hold counted, never overdraft
  // protection (D107). The ledger checks it again in its own update.
  private checkAvailable(account: AccountDocument, amountCents: number) {
    const available = account.balanceCents - account.holdsCents;
    if (available < amountCents) throw this.notEnough(available);
  }

  // The staff member as they are now, in this transaction (as D75).
  private async liveStaff(staff: StaffSession, permission: Permission, session: ClientSession) {
    const me = await staffService.findActiveById(staff.staffId, session);
    if (!me || !staffService.can(me.role, permission)) throw new CashRefused(CashRefusal.RoleChanged, 403, "Your role doesn't allow this.");
    return me;
  }

  // ----- Records -----

  private async member(publicId: string, session: ClientSession) {
    const member = await memberService.findByPublicId(publicId, session);
    if (!member) throw this.notFound();
    return member;
  }

  private async memberById(id: Types.ObjectId, session: ClientSession) {
    const member = await Member.findById(id, null, { session });
    if (!member) throw this.notFound();
    return member as unknown as MemberDocument;
  }

  private async account(member: MemberDocument, publicId: string, session: ClientSession) {
    const account = (await accountService.listForMember(member.id, session)).find((each) => each.publicId === publicId);
    if (!account) throw new CashRefused(CashRefusal.AccountNotAllowed, 404, "We couldn't find that account.", { field: "accountId" });
    return this.usable(account);
  }

  private async accountById(member: MemberDocument, id: Types.ObjectId, session: ClientSession) {
    const account = (await accountService.listForMember(member.id, session)).find((each) => each._id.equals(id));
    if (!account) throw this.notFound();
    return this.usable(account);
  }

  private usable(account: AccountDocument) {
    if (!CASH_ACCOUNTS.includes(account.type)) throw new CashRefused(CashRefusal.AccountNotAllowed, 422, "Cash can go only to or from an open checking or savings account.", { field: "accountId" });
    if (account.status !== AccountStatus.Open) throw this.notOpen();
    return account;
  }

  private async findRequest(publicId: string, session?: ClientSession) {
    const request = await CashRequest.findOne({ publicId }, null, { session });
    if (!request) throw this.notFound();
    return request;
  }

  private async availableNow(accountId: Types.ObjectId, session: ClientSession) {
    const account = (await accountService.findById(accountId, session))!;
    return account.balanceCents - account.holdsCents;
  }

  private postedOf(day: { depositedCents: number; withdrawnCents: number } | null, direction: CashDirection) {
    if (!day) return 0;
    return direction === CashDirection.Deposit ? day.depositedCents : day.withdrawnCents;
  }

  // ----- Answers -----

  // As staff see a request (D110): built from this list of fields only.
  public async dto(request: ICashRequest & { _id: Types.ObjectId }, staff: StaffSession, session?: ClientSession): Promise<ICashRequestDto> {
    const staffIds = [request.requestedBy.staffId, request.approvedBy?.staffId, request.rejectedBy?.staffId].filter(Boolean) as Types.ObjectId[];
    const found = await Staff.find({ _id: mongoose.trusted({ $in: staffIds }) }, { name: 1 }, { session }).lean();
    const names = new Map(found.map((each) => [String(each._id), this.shortName(each.name)]));
    const nameOf = (id?: Types.ObjectId | null) => (id ? (names.get(String(id)) ?? null) : null);
    const member = await Member.findById(request.memberId, { firstName: 1, lastName: 1, publicId: 1 }, { session }).lean();
    const account = await accountService.findById(request.accountId, session);
    const journal = request.journalId ? await Journal.findById(request.journalId, { reference: 1 }, { session }).lean() : null;
    const isPending = request.status === CashStatus.Pending;
    const isMine = String(request.requestedBy.staffId) === staff.staffId;
    return {
      id: request.publicId,
      status: request.status,
      direction: request.direction,
      amountCents: request.amountCents,
      member: { id: member?.publicId ?? "", name: member ? this.shortName(`${member.firstName} ${member.lastName}`) : "" },
      account: { id: account?.publicId ?? "", type: account?.type ?? "", masked: account ? accountService.maskedNumber(account) : "" },
      note: request.note ?? null,
      idChecked: request.idChecked ?? null,
      requestedBy: nameOf(request.requestedBy.staffId) ?? "Staff",
      requestedByRole: request.requestedBy.role,
      requestedAt: request.requestedAt.toISOString(),
      needsSecondApprover: request.requiresSecondApprover,
      postedBeforeCents: request.postedBeforeCents,
      approvedBy: nameOf(request.approvedBy?.staffId),
      approvalNote: request.approvalNote ?? null,
      rejectedBy: nameOf(request.rejectedBy?.staffId),
      rejectReason: request.rejectReason ?? null,
      rejectNote: request.rejectNote ?? null,
      decidedAt: request.decidedAt ? request.decidedAt.toISOString() : null,
      reference: journal?.reference ?? null,
      postedOn: request.postedOn ?? null,
      canApprove: isPending && !isMine && staffService.can(staff.role, Permission.CashApprove),
      canCancel: isPending && isMine,
      isMine,
    };
  }

  // ----- Audit -----

  // Never the staff note (D108).
  private audit(staff: StaffSession, action: AuditAction, request: Pick<ICashRequest, "publicId" | "amountCents" | "direction" | "accountId" | "memberId" | "journalId">, account: AccountDocument | null, reason: string | null, session: ClientSession) {
    return auditService.record(
      {
        actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
        action,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.CashRequest, id: String((request as { _id?: Types.ObjectId })._id ?? "") },
        sessionId: staff.sessionId,
        reason,
        details: {
          request: request.publicId,
          direction: request.direction,
          amountCents: request.amountCents,
          ...(account && { account: accountService.maskedNumber(account) }),
          ...(request.journalId && { journalId: String(request.journalId) }),
        },
      },
      session,
    );
  }

  private auditRead(staff: StaffSession, action: AuditAction, target: { type: AuditTargetType; id: string } | null, details: Record<string, unknown>) {
    return auditService.record({
      actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
      action,
      outcome: AuditOutcome.Success,
      target,
      sessionId: staff.sessionId,
      details,
    });
  }

  private async refusalTarget(staff: StaffSession, details: Record<string, unknown>) {
    if (details.at === "list") return { type: AuditTargetType.Staff, id: staff.staffId };
    const text = (value: unknown) => (typeof value === "string" && value.length <= 64 ? value : null);
    const request = text(details.request) && (await CashRequest.findOne({ publicId: text(details.request) }, { _id: 1 }).lean());
    if (request) return { type: AuditTargetType.CashRequest, id: String(request._id) };
    const member = text(details.member) && (await Member.findOne({ publicId: text(details.member) }, { _id: 1 }).lean());
    return member ? { type: AuditTargetType.Member, id: String(member._id) } : null;
  }

  // ----- Small things -----

  private async earlier(scope: string, key: string, requestHash: string, session: ClientSession) {
    const stored = await idempotencyService.find(scope, key, session);
    if (!stored) return null;
    if (stored.requestHash !== requestHash) throw new CashRefused(CashRefusal.KeyMismatch, 422, "This request was already used for something else. Nothing changed.");
    return { status: stored.responseStatus, body: stored.responseBody };
  }

  // "Sam T.": what staff see of members and each other in lists.
  private shortName(name: string) {
    const [first = "", ...rest] = name.trim().split(/\s+/);
    const last = rest.at(-1);
    return last ? `${first} ${last[0].toUpperCase()}.` : first;
  }

  private clip(details: Record<string, unknown>) {
    return Object.fromEntries(Object.entries(details).map(([key, value]) => [key, typeof value === "string" ? value.slice(0, 64) : value]));
  }

  private notFound() {
    return new CashRefused(CashRefusal.NotFound, 404, "We couldn't find that.");
  }

  private notOpen() {
    return new CashRefused(CashRefusal.AccountNotOpen, 422, "This account isn't open, so no cash can go to or from it. Nothing moved.", { field: "accountId" });
  }

  private notEnough(availableCents: number) {
    const shown = Math.max(0, availableCents);
    return new CashRefused(CashRefusal.InsufficientFunds, 422, `This account has only ${formatCents(shown)} available. Nothing moved.`, { field: "amountCents", availableCents: shown });
  }

  private notPending(request: Pick<ICashRequest, "publicId">) {
    return new CashRefused(CashRefusal.RequestNotPending, 409, "This request isn't waiting any more. Nothing changed.", { request: request.publicId });
  }

  private scope(staff: StaffSession) {
    return `staff:${staff.staffId}`;
  }
}

export const cashService = new CashService();
