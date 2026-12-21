import mongoose, { ClientSession, Types } from "mongoose";
import { formatDate } from "../../../utils/date";
import { formatCents } from "../../../utils/money";
import { AccountKind, AccountStatus, GlCode } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import config from "../config";
import { Dispute } from "../dispute/entity";
import { DisputeStatus } from "../dispute/enum";
import { staffHoldService } from "../hold/staff";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { claimJournal } from "../ledger/claim";
import { Journal, LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType, LedgerErrorCode } from "../ledger/enum";
import { LedgerError } from "../ledger/error";
import { IJournal, ILedgerEntry } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import Member from "../member/entity";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import Staff from "../staff/entity";
import { Permission } from "../staff/enum";
import { staffService } from "../staff/service";
import { StaffSession } from "../utils/auth";
import { CashRequest } from "../cash/entity";
import { NOT_REVERSIBLE, REVERSIBLE_TYPES } from "./constant";
import { ReversalRequest } from "./entity";
import { ReversalRefusal, ReversalStatus, ReversalView } from "./enum";
import { ReversalRefused } from "./error";
import {
  IApproveReversalInput,
  IRejectReversalInput,
  IRequestReversalInput,
  IReversalEntryDto,
  IReversalListQuery,
  IReversalQuoteDto,
  IReversalRequestDto,
  IReversalRequest,
  ReversalRequestDocument,
} from "./interface";

type Answer = (data: unknown) => IStoredAnswer;
type JournalRecord = IJournal & { _id: Types.ObjectId };
type EntryRecord = ILedgerEntry & { _id: Types.ObjectId };

// The internal accounts by what staff see of them.
const GL_NAMES: Record<string, string> = {
  [GlCode.FeeIncome]: `Fee income (${config.app.shortName})`,
  [GlCode.DemoFunding]: `Opening funds (${config.app.shortName})`,
  [GlCode.TellerCash]: `Cash at the counter (${config.app.shortName})`,
};

const OPEN_DISPUTE = [DisputeStatus.Submitted, DisputeStatus.ProvisionalCredit];

// Reversals of whole posted journals by staff (D75): under the threshold
// they post at once; at or above it a second compliance_admin, never the
// requester, approves. Every change is one transaction with its audit
// record, notifications and stored answer.
class ReversalService {
  // ----- The journal and what reversing it would do -----

  public async quote(staff: StaffSession, reference: string): Promise<IReversalQuoteDto> {
    const journal = await this.journalByReference(reference);
    const entries = await this.entriesOf(journal._id);
    const accounts = await this.accountsOf(entries);
    const owners = await this.ownersOf(accounts);
    const blocker = (await this.blocker(journal, null)) ?? (await this.cashRequester(journal, staff.staffId, null));
    const money = blocker ? null : this.moneyProblem(entries, accounts);
    const active = await ReversalRequest.findOne({ journalId: journal._id, active: true }, { publicId: 1, status: 1 }).lean();
    const reversedBy = await Journal.findOne({ reversesJournalId: journal._id }, { reference: 1 }).lean();
    const total = this.total(entries);
    await this.auditRead(staff, AuditAction.StaffJournalViewed, { type: AuditTargetType.Journal, id: String(journal._id) }, { reference: journal.reference, type: journal.type });
    return {
      journal: { reference: journal.reference, type: journal.type, effectiveDate: journal.effectiveDate, postedAt: journal.postedAt.toISOString(), totalCents: total },
      entries: entries.map((entry) => this.entryDto(entry, accounts, owners, false)),
      effect: entries.map((entry) => this.entryDto(entry, accounts, owners, true)),
      reversible: !blocker && !money,
      why: blocker?.message ?? money?.message ?? null,
      refusal: blocker?.reason ?? money?.reason ?? null,
      needsSecondApprover: total >= config.staff.reversals.secondApproverFromCents,
      request: active ? { id: active.publicId, status: active.status } : null,
      reversedBy: reversedBy?.reference ?? null,
    };
  }

  // ----- Request (posts at once under the threshold) -----

  public async request(staff: StaffSession, body: IRequestReversalInput, key: string, answer: { posted: Answer; pending: Answer }): Promise<{ answer: IStoredAnswer; notificationIds: string[] }> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("reversal-request", body);
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return { answer: earlier, notificationIds: [] };

      const me = await this.liveStaff(staff, Permission.ReversalsRequest, session);
      const journal = await this.journalByReference(body.reference, session);
      await claimJournal(journal._id, session);
      const blocker = (await this.blocker(journal, session)) ?? (await this.cashRequester(journal, staff.staffId, session));
      if (blocker) throw blocker;
      const entries = await this.entriesOf(journal._id, session);
      const accounts = await this.accountsOf(entries, session);
      const money = this.moneyProblem(entries, accounts);
      if (money) throw money;
      const total = this.total(entries);
      const needsSecond = total >= config.staff.reversals.secondApproverFromCents;
      const now = new Date();
      const memberIds = [...new Set([...accounts.values()].filter((account) => account.kind === AccountKind.Member).map((account) => String(account.memberId)))].map((id) => new Types.ObjectId(id));
      const [request] = await ReversalRequest.create(
        [
          {
            journalId: journal._id,
            journalReference: journal.reference,
            journalType: journal.type,
            amountCents: total,
            memberIds,
            reason: body.reason,
            note: body.note || null,
            requestedBy: { staffId: new Types.ObjectId(staff.staffId), role: me.role },
            requestedAt: now,
            requiresSecondApprover: needsSecond,
            status: ReversalStatus.Pending,
            active: true,
          },
        ],
        { session },
      ).catch((error) => {
        // Another request for this journal committed first: on the next try
        // it is visible and refused as pending or reversed.
        if ((error as { code?: number }).code === 11000) throw new LedgerError(LedgerErrorCode.VersionConflict, "Another request for this journal was written first");
        throw error;
      });

      if (needsSecond) {
        await this.audit(staff, AuditAction.ReversalRequested, journal, request, body.reason, session);
        const result = answer.pending({ request: await this.requestDto(request, staff, session) });
        await idempotencyService.store(scope, key, requestHash, result, session);
        return { answer: result, notificationIds: [] };
      }

      const { notificationIds, reversalJournalId, debits } = await this.post(request, journal, entries, accounts, { type: AuditActorType.Staff, id: staff.staffId }, session);
      await ReversalRequest.updateOne({ _id: request._id, revision: 0 }, { $set: { status: ReversalStatus.Posted, decidedAt: now, reversalJournalId, debits }, $inc: { revision: 1 } }, { session });
      const posted = (await ReversalRequest.findById(request._id, null, { session }))!;
      await this.audit(staff, AuditAction.ReversalPosted, journal, posted, body.reason, session);
      const result = answer.posted({ request: await this.requestDto(posted, staff, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return { answer: result, notificationIds };
    });
  }

  // ----- Second approver -----

  public async approve(staff: StaffSession, publicId: string, body: IApproveReversalInput, key: string, answer: Answer): Promise<{ answer: IStoredAnswer; notificationIds: string[] }> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("reversal-approve", { publicId, ...body });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return { answer: earlier, notificationIds: [] };

      const request = await this.findRequest(publicId, session);
      if (String(request.requestedBy.staffId) === staff.staffId) {
        throw new ReversalRefused(ReversalRefusal.RequesterCannotApprove, 403, "You requested this reversal, so someone else must approve it.", { request: request.publicId });
      }
      const me = await this.liveStaff(staff, Permission.ReversalsApprove, session);
      if (request.status !== ReversalStatus.Pending) throw this.notPending(request);
      const journal = await Journal.findById(request.journalId, null, { session }).lean<JournalRecord>();
      if (!journal) throw this.notFound();
      await claimJournal(journal._id, session);
      const blocker = (await this.blocker(journal, session, request._id)) ?? (await this.cashRequester(journal, staff.staffId, session));
      if (blocker) throw blocker;
      const entries = await this.entriesOf(journal._id, session);
      const accounts = await this.accountsOf(entries, session);
      const money = this.moneyProblem(entries, accounts);
      if (money) throw money;

      const { notificationIds, reversalJournalId, debits } = await this.post(request, journal, entries, accounts, { type: AuditActorType.Staff, id: staff.staffId }, session);
      const done = await ReversalRequest.updateOne(
        { _id: request._id, status: ReversalStatus.Pending, revision: request.revision },
        {
          $set: {
            status: ReversalStatus.Posted,
            approvedBy: { staffId: new Types.ObjectId(staff.staffId), role: me.role },
            approvalNote: body.note || null,
            decidedAt: new Date(),
            reversalJournalId,
            debits,
          },
          $inc: { revision: 1 },
        },
        { session },
      );
      if (!done.modifiedCount) throw this.notPending(request);
      const posted = (await ReversalRequest.findById(request._id, null, { session }))!;
      await this.audit(staff, AuditAction.ReversalApproved, journal, posted, null, session);
      const result = answer({ request: await this.requestDto(posted, staff, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return { answer: result, notificationIds };
    });
  }

  public async reject(staff: StaffSession, publicId: string, body: IRejectReversalInput, key: string, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("reversal-reject", { publicId, ...body });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return earlier;

      const request = await this.findRequest(publicId, session);
      const me = await this.liveStaff(staff, Permission.ReversalsApprove, session);
      if (request.status !== ReversalStatus.Pending) throw this.notPending(request);
      const done = await ReversalRequest.updateOne(
        { _id: request._id, status: ReversalStatus.Pending, revision: request.revision },
        {
          $set: { status: ReversalStatus.Rejected, rejectedBy: { staffId: new Types.ObjectId(staff.staffId), role: me.role }, rejectReason: body.reason, rejectNote: body.note || null, decidedAt: new Date() },
          $unset: { active: 1 },
          $inc: { revision: 1 },
        },
        { session },
      );
      if (!done.modifiedCount) throw this.notPending(request);
      const journal = (await Journal.findById(request.journalId, null, { session }).lean<JournalRecord>())!;
      await this.audit(staff, AuditAction.ReversalRejected, journal, request, body.reason, session);
      const after = (await ReversalRequest.findById(request._id, null, { session }))!;
      const result = answer({ request: await this.requestDto(after, staff, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return result;
    });
  }

  // The requester only, while it is pending.
  public async cancel(staff: StaffSession, publicId: string, key: string, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction(async (session) => {
      const scope = this.scope(staff);
      const requestHash = idempotencyService.requestHash("reversal-cancel", { publicId });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return earlier;

      const request = await this.findRequest(publicId, session);
      if (String(request.requestedBy.staffId) !== staff.staffId) {
        throw new ReversalRefused(ReversalRefusal.NotRequester, 403, "Only the staff member who requested this reversal can cancel it.", { request: request.publicId });
      }
      await this.liveStaff(staff, Permission.ReversalsRequest, session);
      if (request.status !== ReversalStatus.Pending) throw this.notPending(request);
      const done = await ReversalRequest.updateOne(
        { _id: request._id, status: ReversalStatus.Pending, revision: request.revision },
        { $set: { status: ReversalStatus.Cancelled, cancelledAt: new Date(), decidedAt: new Date() }, $unset: { active: 1 }, $inc: { revision: 1 } },
        { session },
      );
      if (!done.modifiedCount) throw this.notPending(request);
      const journal = (await Journal.findById(request.journalId, null, { session }).lean<JournalRecord>())!;
      await this.audit(staff, AuditAction.ReversalCancelled, journal, request, null, session);
      const after = (await ReversalRequest.findById(request._id, null, { session }))!;
      const result = answer({ request: await this.requestDto(after, staff, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return result;
    });
  }

  // ----- Lists and one request -----

  public async list(staff: StaffSession, { view, cursor }: IReversalListQuery) {
    if (view !== ReversalView.Mine && !staffService.can(staff.role, Permission.ReversalsApprove)) {
      throw new ReversalRefused(ReversalRefusal.ViewNotAllowed, 403, "Your role doesn't allow this.", { view });
    }
    const { pageSize } = config.staff.reversals;
    const oldestFirst = view === ReversalView.Queue;
    const filter: Record<string, unknown> = {
      ...(view === ReversalView.Mine && { "requestedBy.staffId": new Types.ObjectId(staff.staffId) }),
      ...(view === ReversalView.Queue && { status: ReversalStatus.Pending }),
    };
    const after = cursor ? await ReversalRequest.findOne({ publicId: cursor }, { _id: 1 }).lean() : null;
    if (cursor && !after) throw new ReversalRefused(ReversalRefusal.InvalidRequest, 400, "This page of requests has expired. Open the list again.", { field: "cursor" });
    const found = await ReversalRequest.find({ ...filter, ...(after && { _id: mongoose.trusted(oldestFirst ? { $gt: after._id } : { $lt: after._id }) }) })
      .sort({ _id: oldestFirst ? 1 : -1 })
      .limit(pageSize + 1);
    const page = found.slice(0, pageSize);
    const count = await ReversalRequest.countDocuments(filter);
    await this.auditRead(staff, AuditAction.ReversalsListed, null, { view, results: page.length, ...(cursor && { nextPage: true }) });
    return {
      requests: await Promise.all(page.map((request) => this.requestDto(request, staff))),
      count,
      nextCursor: found.length > pageSize ? page.at(-1)!.publicId : null,
    };
  }

  public async get(staff: StaffSession, publicId: string) {
    const request = await this.findRequest(publicId);
    // A teller sees only their own requests; approvers see all.
    if (String(request.requestedBy.staffId) !== staff.staffId && !staffService.can(staff.role, Permission.ReversalsApprove)) throw this.notFound();
    const journal = (await Journal.findById(request.journalId).lean<JournalRecord>())!;
    const entries = await this.entriesOf(journal._id);
    const accounts = await this.accountsOf(entries);
    const owners = await this.ownersOf(accounts);
    await this.auditRead(staff, AuditAction.ReversalViewed, { type: AuditTargetType.ReversalRequest, id: String(request._id) }, { request: request.publicId, reference: request.journalReference });
    return {
      request: await this.requestDto(request, staff),
      journal: { reference: journal.reference, type: journal.type, effectiveDate: journal.effectiveDate, postedAt: journal.postedAt.toISOString(), totalCents: request.amountCents },
      entries: entries.map((entry) => this.entryDto(entry, accounts, owners, false)),
      effect: entries.map((entry) => this.entryDto(entry, accounts, owners, true)),
    };
  }

  // Every refused request by a signed-in staff member; requests over a rate
  // limit aren't recorded (D45).
  // The target is the request or the journal the refusal is about, when
  // it exists (AUD-001); a made-up id or reference has none.
  public async auditRefusal(staff: StaffSession, reason: ReversalRefusal, details: Record<string, unknown> = {}) {
    return auditService.record({
      actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
      action: AuditAction.ReversalRefused,
      outcome: AuditOutcome.Failure,
      target: await this.refusalTarget(details),
      sessionId: staff.sessionId,
      reason,
      details: { ...this.clip(details), at: "reversal" },
    });
  }

  private async refusalTarget(details: Record<string, unknown>) {
    const text = (value: unknown) => (typeof value === "string" && value.length <= 64 ? value : null);
    const request = text(details.request) && (await ReversalRequest.findOne({ publicId: text(details.request) }, { _id: 1 }).lean());
    if (request) return { type: AuditTargetType.ReversalRequest, id: String(request._id) };
    const journal = text(details.reference) && (await Journal.findOne({ reference: text(details.reference) }, { _id: 1 }).lean());
    return journal ? { type: AuditTargetType.Journal, id: String(journal._id) } : null;
  }

  // ----- Posting -----

  // The reversal journal, the request's posting fields and the members'
  // notifications, in the caller's transaction. Returns the notifications
  // whose emails go after the commit.
  private async post(request: ReversalRequestDocument, journal: JournalRecord, entries: EntryRecord[], accounts: Map<string, AccountDocument>, initiator: { type: AuditActorType; id: string }, session: ClientSession) {
    const debits = entries
      .filter((entry) => entry.side === EntrySide.Credit && accounts.get(String(entry.accountId))!.kind === AccountKind.Member)
      .map((entry) => {
        const account = accounts.get(String(entry.accountId))!;
        return { accountId: account._id, amountCents: entry.amountCents, availableBeforeCents: account.balanceCents - account.holdsCents };
      });
    let reversal;
    try {
      ({ journal: reversal } = await ledgerService.reverse(
        { journalId: String(journal._id), initiator, idempotencyKey: `reversal:${journal._id}`, memo: "Reversal", relatedId: String(request._id), describe: true },
        session,
      ));
    } catch (error) {
      if (error instanceof LedgerError && error.code === LedgerErrorCode.InsufficientFunds) throw this.moneyProblem(entries, accounts) ?? error;
      if (error instanceof LedgerError && error.code === LedgerErrorCode.AccountNotOpen) throw this.notOpen();
      if (error instanceof LedgerError && error.code === LedgerErrorCode.AlreadyReversed) throw this.alreadyReversed();
      throw error;
    }

    // One notification per member: what came back and what was taken.
    const byMember = new Map<string, { credited: string[]; debited: string[] }>();
    for (const entry of entries) {
      const account = accounts.get(String(entry.accountId))!;
      if (account.kind !== AccountKind.Member) continue;
      const memberId = String(account.memberId);
      const parts = byMember.get(memberId) ?? { credited: [], debited: [] };
      const text = `${formatCents(entry.amountCents)} ${entry.side === EntrySide.Debit ? "came back to" : "was taken from"} your ${this.nameOf(account)}`;
      (entry.side === EntrySide.Debit ? parts.credited : parts.debited).push(text);
      byMember.set(memberId, parts);
    }
    const ids: string[] = [];
    const firstAccount = (memberId: string) => [...accounts.values()].find((account) => String(account.memberId) === memberId)!;
    for (const [memberId, { credited, debited }] of byMember) {
      const id = await notificationService.notify(
        {
          memberId,
          kind: NotificationKind.TransactionReversed,
          title: "Transaction reversed",
          body: `${[...credited, ...debited].join("; ")}: the ${this.typeWords(journal)} ${journal.reference} of ${formatDate(journal.effectiveDate)} was reversed by ${config.app.shortName}.`,
          link: { type: NotificationLinkType.Account, id: firstAccount(memberId).publicId! },
          journalId: String(reversal._id),
          withEmail: debited.length > 0,
        },
        session,
      );
      if (id && debited.length) ids.push(id);
    }
    return { notificationIds: ids, reversalJournalId: reversal._id, debits };
  }

  // ----- Checks -----

  // Why this journal can't be reversed now, apart from money; null when it
  // can. `own`: the request being approved, which doesn't block itself.
  private async blocker(journal: JournalRecord, session: ClientSession | null, own?: Types.ObjectId): Promise<ReversalRefused | null> {
    if (!REVERSIBLE_TYPES.includes(journal.type)) {
      return new ReversalRefused(ReversalRefusal.NotReversible, 422, NOT_REVERSIBLE[journal.type] ?? "This kind of transaction can't be reversed.", { reference: journal.reference, type: journal.type });
    }
    if (await Journal.exists({ reversesJournalId: journal._id }).session(session)) return this.alreadyReversed();
    const active = await ReversalRequest.findOne({ journalId: journal._id, active: true }, null, { session }).lean();
    if (active && !(own && active._id.equals(own))) {
      return active.status === ReversalStatus.Posted ? this.alreadyReversed() : new ReversalRefused(ReversalRefusal.ReversalPending, 409, "A reversal of this transaction is already waiting for approval.", { request: active.publicId });
    }
    // Owner, 2026-12-20: any dispute that counts blocks a reversal, open or
    // resolved, so a debit is never paid back twice.
    const dispute = await Dispute.findOne({ journalId: journal._id, counts: true }, { status: 1 }, { session }).lean();
    if (dispute) {
      return OPEN_DISPUTE.includes(dispute.status)
        ? new ReversalRefused(ReversalRefusal.DisputeOpen, 409, "The member has an open dispute of this transaction. Resolve the dispute instead.", { reference: journal.reference })
        : new ReversalRefused(ReversalRefusal.DisputeResolved, 409, "A dispute of this transaction was already resolved, so it can't be reversed.", { reference: journal.reference });
    }
    return null;
  }

  // Nobody reverses, or approves the reversal of, cash they asked for
  // themselves (D109): the counter needs two people for that too.
  private async cashRequester(journal: JournalRecord, staffId: string, session: ClientSession | null): Promise<ReversalRefused | null> {
    if (journal.type !== JournalType.CashDeposit && journal.type !== JournalType.CashWithdrawal) return null;
    const cash = await CashRequest.findOne({ journalId: journal._id }, { requestedBy: 1 }, { session }).lean();
    if (!cash || String(cash.requestedBy.staffId) !== staffId) return null;
    return new ReversalRefused(ReversalRefusal.CashRequester, 403, "You asked for this cash, so someone else must reverse it.", { reference: journal.reference });
  }

  // Every member account the reversal debits must be open and have at
  // least that much available, every hold counted (D75). The ledger checks
  // it again in its own update.
  private moneyProblem(entries: EntryRecord[], accounts: Map<string, AccountDocument>): ReversalRefused | null {
    for (const entry of entries) {
      const account = accounts.get(String(entry.accountId))!;
      if (account.kind !== AccountKind.Member) continue;
      if (account.status !== AccountStatus.Open) return this.notOpen();
    }
    for (const entry of entries) {
      const account = accounts.get(String(entry.accountId))!;
      if (account.kind !== AccountKind.Member || entry.side !== EntrySide.Credit) continue;
      const available = account.balanceCents - account.holdsCents;
      if (available < entry.amountCents) {
        const shown = Math.max(0, available);
        return new ReversalRefused(
          ReversalRefusal.InsufficientFunds,
          422,
          `${this.capital(this.nameOf(account))} has only ${formatCents(shown)} available. Place a hold or contact the member. Nothing moved.`,
          { account: accountService.maskedNumber(account), availableCents: shown },
        );
      }
    }
    return null;
  }

  // The staff member as they are now, in this transaction: a role that
  // changed since sign-in is refused (D75).
  private async liveStaff(staff: StaffSession, permission: Permission, session: ClientSession) {
    const me = await staffService.findActiveById(staff.staffId, session);
    if (!me || !staffService.can(me.role, permission)) throw new ReversalRefused(ReversalRefusal.RoleChanged, 403, "Your role doesn't allow this.");
    return me;
  }

  // ----- Reads -----

  private async journalByReference(reference: string, session?: ClientSession): Promise<JournalRecord> {
    const journal = await Journal.findOne({ reference }, null, { session }).lean<JournalRecord>();
    if (!journal) throw this.notFound();
    return journal;
  }

  private entriesOf(journalId: Types.ObjectId, session?: ClientSession): Promise<EntryRecord[]> {
    return LedgerEntry.find({ journalId }, null, { session }).sort({ _id: 1 }).lean<EntryRecord[]>();
  }

  private async accountsOf(entries: EntryRecord[], session?: ClientSession) {
    const accounts = new Map<string, AccountDocument>();
    for (const entry of entries) {
      const account = await accountService.findById(entry.accountId, session);
      if (account) accounts.set(String(entry.accountId), account);
    }
    return accounts;
  }

  private async ownersOf(accounts: Map<string, AccountDocument>) {
    const ids = [...accounts.values()].filter((account) => account.memberId).map((account) => account.memberId!);
    const members = await Member.find({ _id: mongoose.trusted({ $in: ids }) }, { firstName: 1, lastName: 1 }).lean();
    return new Map(members.map((member) => [String(member._id), staffHoldService.shortName(`${member.firstName} ${member.lastName}`)]));
  }

  private async findRequest(publicId: string, session?: ClientSession) {
    const request = await ReversalRequest.findOne({ publicId }, null, { session });
    if (!request) throw this.notFound();
    return request;
  }

  // ----- Answers -----

  private entryDto(entry: EntryRecord, accounts: Map<string, AccountDocument>, owners: Map<string, string>, reversed: boolean): IReversalEntryDto {
    const account = accounts.get(String(entry.accountId))!;
    const side = reversed ? (entry.side === EntrySide.Debit ? EntrySide.Credit : EntrySide.Debit) : entry.side;
    const isMember = account.kind === AccountKind.Member;
    const available = account.balanceCents - account.holdsCents;
    return {
      account: isMember ? this.capital(this.nameOf(account)) : (GL_NAMES[account.glCode ?? ""] ?? config.app.shortName),
      owner: isMember ? (owners.get(String(account.memberId)) ?? null) : null,
      side,
      amountCents: entry.amountCents,
      availableBeforeCents: reversed && isMember ? available : null,
      availableAfterCents: reversed && isMember ? available + (side === EntrySide.Credit ? entry.amountCents : -entry.amountCents) : null,
    };
  }

  private async requestDto(request: Pick<IReversalRequest, "publicId" | "status" | "journalReference" | "journalType" | "amountCents" | "reason" | "note" | "requestedBy" | "requestedAt" | "requiresSecondApprover" | "approvedBy" | "approvalNote" | "rejectedBy" | "rejectReason" | "rejectNote" | "decidedAt" | "reversalJournalId" | "memberIds">, staff: StaffSession, session?: ClientSession): Promise<IReversalRequestDto> {
    const staffIds = [request.requestedBy.staffId, request.approvedBy?.staffId, request.rejectedBy?.staffId].filter(Boolean) as Types.ObjectId[];
    const found = await Staff.find({ _id: mongoose.trusted({ $in: staffIds }) }, { name: 1 }, { session }).lean();
    const names = new Map(found.map((each) => [String(each._id), staffHoldService.shortName(each.name)]));
    const nameOf = (id?: Types.ObjectId | null) => (id ? (names.get(String(id)) ?? null) : null);
    const reversal = request.reversalJournalId ? await Journal.findById(request.reversalJournalId, { reference: 1 }, { session }).lean() : null;
    const members = await Member.find({ _id: mongoose.trusted({ $in: request.memberIds ?? [] }) }, { firstName: 1, lastName: 1 }, { session }).lean();
    const isPending = request.status === ReversalStatus.Pending;
    const isRequester = String(request.requestedBy.staffId) === staff.staffId;
    return {
      id: request.publicId,
      status: request.status,
      journal: { reference: request.journalReference, type: request.journalType, totalCents: request.amountCents },
      reason: request.reason,
      note: request.note ?? null,
      requestedBy: nameOf(request.requestedBy.staffId) ?? "Staff",
      requestedAt: request.requestedAt.toISOString(),
      needsSecondApprover: request.requiresSecondApprover,
      approvedBy: nameOf(request.approvedBy?.staffId),
      approvalNote: request.approvalNote ?? null,
      rejectedBy: nameOf(request.rejectedBy?.staffId),
      rejectReason: request.rejectReason ?? null,
      rejectNote: request.rejectNote ?? null,
      decidedAt: request.decidedAt ? request.decidedAt.toISOString() : null,
      reversalReference: reversal?.reference ?? null,
      canApprove: isPending && !isRequester && staffService.can(staff.role, Permission.ReversalsApprove),
      canCancel: isPending && isRequester,
      members: members.map((member) => staffHoldService.shortName(`${member.firstName} ${member.lastName}`)),
    };
  }

  // ----- Audit -----

  private audit(staff: StaffSession, action: AuditAction, journal: JournalRecord, request: Pick<IReversalRequest, "publicId" | "amountCents"> & { reversalJournalId?: Types.ObjectId | null }, reason: string | null, session: ClientSession) {
    return auditService.record(
      {
        actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
        action,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.Journal, id: String(journal._id) },
        sessionId: staff.sessionId,
        reason,
        details: { request: request.publicId, reference: journal.reference, type: journal.type, amountCents: request.amountCents, ...(request.reversalJournalId && { reversalJournalId: String(request.reversalJournalId) }) },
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

  // ----- Small things -----

  private async earlier(scope: string, key: string, requestHash: string, session: ClientSession) {
    const stored = await idempotencyService.find(scope, key, session);
    if (!stored) return null;
    if (stored.requestHash !== requestHash) throw new ReversalRefused(ReversalRefusal.KeyMismatch, 422, "This request was already used for something else. Nothing changed.");
    return { status: stored.responseStatus, body: stored.responseBody };
  }

  private total(entries: EntryRecord[]) {
    return entries.filter((entry) => entry.side === EntrySide.Debit).reduce((sum, entry) => sum + entry.amountCents, 0);
  }

  private typeWords(journal: JournalRecord) {
    if (journal.type === JournalType.CashDeposit) return "cash deposit";
    if (journal.type === JournalType.CashWithdrawal) return "cash withdrawal";
    return journal.type === JournalType.Fee ? "fee" : "transfer";
  }

  private nameOf(account: AccountDocument) {
    return `${account.type} ${accountService.maskedNumber(account)}`;
  }

  private capital(text: string) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  private clip(details: Record<string, unknown>) {
    return Object.fromEntries(Object.entries(details).map(([key, value]) => [key, typeof value === "string" ? value.slice(0, 64) : value]));
  }

  private notFound() {
    return new ReversalRefused(ReversalRefusal.NotFound, 404, "We couldn't find that.");
  }

  private notOpen() {
    return new ReversalRefused(ReversalRefusal.AccountNotOpen, 422, "An account this reversal touches isn't open, so it can't be reversed. Nothing moved.");
  }

  private alreadyReversed() {
    return new ReversalRefused(ReversalRefusal.AlreadyReversed, 409, "This transaction was already reversed. Nothing moved.");
  }

  private notPending(request: Pick<IReversalRequest, "publicId">) {
    return new ReversalRefused(ReversalRefusal.RequestNotPending, 409, "This request isn't waiting any more. Nothing changed.", { request: request.publicId });
  }

  private scope(staff: StaffSession) {
    return `staff:${staff.staffId}`;
  }
}

export const reversalService = new ReversalService();
