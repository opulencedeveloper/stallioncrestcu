import mongoose, { ClientSession, Types } from "mongoose";
import { formatCents } from "../../../utils/money";
import { AccountKind, AccountStatus, GlCode } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { calendarDate } from "../utils/calendar-date";
import config from "../config";
import { staffHoldService } from "../hold/staff";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { claimJournal } from "../ledger/claim";
import { Journal, LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType, LedgerErrorCode } from "../ledger/enum";
import { LedgerError } from "../ledger/error";
import { IJournal, ILedgerEntry, IPostEntry } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import Member from "../member/entity";
import { MemberStatus } from "../member/enum";
import { memberService } from "../member/service";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import { ReversalRequest } from "../reversal/entity";
import { ReversalStatus } from "../reversal/enum";
import Staff from "../staff/entity";
import { Permission } from "../staff/enum";
import { staffService } from "../staff/service";
import { Transfer } from "../transfer/entity";
import { TransferStatus } from "../transfer/enum";
import { StaffSession } from "../utils/auth";
import { Dispute } from "./entity";
import { DisputeAction, DisputeOutcome, DisputeRefusal, DisputeStatus } from "./enum";
import { DisputeRefused } from "./error";
import { DisputeDocument, IDispute, IDisputeQuoteQuery, IMemberDisputeDto, IProvisionalCreditInput, IResolveDisputeInput, ISubmitDisputeInput } from "./interface";

type Answer = (data: unknown) => IStoredAnswer;
type JournalRecord = IJournal & { _id: Types.ObjectId };
type EntryRecord = ILedgerEntry & { _id: Types.ObjectId };
export interface MemberActor {
  memberId: string;
  sessionId: string;
}

// The debits a member can dispute (D76).
export const DISPUTABLE_TYPES: readonly JournalType[] = [JournalType.P2pTransfer, JournalType.AchOut, JournalType.Billpay, JournalType.Fee];
// Transfers with a step that can still bring the money back.
const STEPPED = [JournalType.AchOut, JournalType.Billpay];
export const OPEN_STATUSES = [DisputeStatus.Submitted, DisputeStatus.ProvisionalCredit];

// Member disputes (D76) and their resolution by staff (D77). Every change
// is one transaction with the dispute's state, history, audit record,
// notification and stored answer; the money is always the member's own
// disputed amount, never one staff type.
class DisputeService {
  // ----- Member: can this debit be disputed? -----

  public async quote(memberId: string, { accountId, reference }: IDisputeQuoteQuery) {
    const { account, journal, entry } = await this.findEntry(memberId, accountId, reference);
    const refusal = await this.eligibility(memberId, journal, entry);
    const dispute = await Dispute.findOne({ entryId: entry._id, counts: true }, { publicId: 1, status: 1 }).lean();
    return {
      transaction: { reference: journal.reference, type: journal.type, date: entry.effectiveDate, text: entry.description ?? journal.memo, amountCents: entry.amountCents },
      account: this.accountDto(account),
      disputable: !refusal,
      why: refusal?.message ?? null,
      refusal: refusal?.reason ?? null,
      maxCents: entry.amountCents,
      dispute: dispute ? { id: dispute.publicId, status: dispute.status } : null,
    };
  }

  // ----- Member: submit and withdraw -----

  public async submit(member: MemberActor, body: ISubmitDisputeInput, key: string, answer: Answer): Promise<{ answer: IStoredAnswer; notificationId: string | null }> {
    return ledgerService.transaction(async (session) => {
      const scope = `member:${member.memberId}`;
      const requestHash = idempotencyService.requestHash("dispute-submit", body);
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return { answer: earlier, notificationId: null };
      // After 48 hours the stored answer is gone, but the dispute keeps its
      // key for good: a late repeat gets the same dispute (as D39).
      const late = await Dispute.findOne({ memberId: member.memberId, idempotencyKey: key }, null, { session });
      if (late) {
        if (late.requestHash !== requestHash) throw this.keyMismatch();
        return { answer: answer({ dispute: await this.memberDto(late, session) }), notificationId: null };
      }

      const owner = await memberService.findById(member.memberId, session);
      if (!owner || owner.status !== MemberStatus.Active) throw new DisputeRefused(DisputeRefusal.MemberNotActive, 403, "Your membership can't do this right now.");
      const { account, journal, entry } = await this.findEntry(member.memberId, body.accountId, body.reference, session);
      await claimJournal(journal._id, session);
      const refusal = await this.eligibility(member.memberId, journal, entry, session);
      if (refusal) throw refusal;
      if (body.amountCents > entry.amountCents) {
        throw new DisputeRefused(DisputeRefusal.AmountTooLarge, 422, `You can dispute up to ${formatCents(entry.amountCents)}, the amount of this transaction.`, { field: "amountCents", maxCents: entry.amountCents });
      }
      const slot = await this.freeSlot(member.memberId, session);
      if (!slot) throw this.tooMany();
      const now = new Date();
      let dispute: DisputeDocument;
      try {
        [dispute] = await Dispute.create(
          [
            {
              memberId: member.memberId,
              accountId: account._id,
              journalId: journal._id,
              journalReference: journal.reference,
              journalType: journal.type,
              entryId: entry._id,
              counts: true,
              entryAmountCents: entry.amountCents,
              entryDate: entry.effectiveDate,
              entryText: entry.description ?? journal.memo,
              amountCents: body.amountCents,
              reason: body.reason,
              description: body.description,
              status: DisputeStatus.Submitted,
              slot,
              submittedOn: calendarDate.today(),
              idempotencyKey: key,
              requestHash,
              history: [{ action: DisputeAction.Submitted, at: now, by: { type: AuditActorType.Member, id: member.memberId, role: null }, reason: body.reason, note: null }],
            },
          ],
          { session },
        );
      } catch (error) {
        // Another dispute of this entry, or for this slot, committed first:
        // on the next try it is visible.
        if ((error as { code?: number }).code === 11000) throw new LedgerError(LedgerErrorCode.VersionConflict, "Another dispute was written first");
        throw error;
      }
      await auditService.record(
        {
          actor: { type: AuditActorType.Member, id: member.memberId },
          action: AuditAction.DisputeSubmitted,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.Dispute, id: String(dispute._id) },
          sessionId: member.sessionId,
          reason: body.reason,
          details: { dispute: dispute.publicId, reference: journal.reference, amountCents: body.amountCents },
        },
        session,
      );
      const notificationId = await notificationService.notify(
        {
          memberId: member.memberId,
          kind: NotificationKind.DisputeReceived,
          title: "Dispute received",
          body: `We received your dispute ${this.referenceOf(dispute)} about ${formatCents(body.amountCents)} ${this.entryText(dispute)}. We'll tell you what we decide.`,
          link: { type: NotificationLinkType.Dispute, id: dispute.publicId },
          withEmail: true,
        },
        session,
      );
      const result = answer({ dispute: await this.memberDto(dispute, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return { answer: result, notificationId };
    });
  }

  public async withdraw(member: MemberActor, publicId: string, key: string, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction(async (session) => {
      const scope = `member:${member.memberId}`;
      const requestHash = idempotencyService.requestHash("dispute-withdraw", { publicId });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return earlier;

      const dispute = await Dispute.findOne({ publicId, memberId: member.memberId }, null, { session });
      if (!dispute) throw this.notFound();
      if (dispute.status !== DisputeStatus.Submitted) throw new DisputeRefused(DisputeRefusal.NotSubmitted, 409, "This dispute can't be withdrawn any more. Nothing changed.");
      const done = await Dispute.updateOne(
        { _id: dispute._id, status: DisputeStatus.Submitted, revision: dispute.revision },
        {
          $set: { status: DisputeStatus.Withdrawn, resolvedAt: new Date() },
          $unset: { slot: 1, counts: 1 },
          $push: { history: { action: DisputeAction.Withdrawn, at: new Date(), by: { type: AuditActorType.Member, id: member.memberId, role: null }, reason: null, note: null } },
          $inc: { revision: 1 },
        },
        { session },
      );
      if (!done.modifiedCount) throw new DisputeRefused(DisputeRefusal.NotSubmitted, 409, "This dispute can't be withdrawn any more. Nothing changed.");
      await auditService.record(
        {
          actor: { type: AuditActorType.Member, id: member.memberId },
          action: AuditAction.DisputeWithdrawn,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.Dispute, id: String(dispute._id) },
          sessionId: member.sessionId,
          details: { dispute: dispute.publicId, reference: dispute.journalReference },
        },
        session,
      );
      const after = (await Dispute.findById(dispute._id, null, { session }))!;
      const result = answer({ dispute: await this.memberDto(after, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return result;
    });
  }

  public async list(memberId: string) {
    const disputes = await Dispute.find({ memberId }).sort({ _id: -1 }).limit(200);
    return { disputes: await Promise.all(disputes.map((dispute) => this.memberDto(dispute))) };
  }

  public async get(memberId: string, publicId: string) {
    const dispute = await Dispute.findOne({ publicId, memberId });
    if (!dispute) throw this.notFound();
    return { dispute: await this.memberDto(dispute) };
  }

  // ----- Staff: the queue and one dispute -----

  public async queue(staff: StaffSession, cursor?: string) {
    const { pageSize } = config.staff.disputes;
    const filter = { status: mongoose.trusted({ $in: OPEN_STATUSES }) };
    const after = cursor ? await Dispute.findOne({ publicId: cursor }, { _id: 1 }).lean() : null;
    if (cursor && !after) throw new DisputeRefused(DisputeRefusal.InvalidRequest, 400, "This page of disputes has expired. Open the list again.", { field: "cursor" });
    const found = await Dispute.find({ ...filter, ...(after && { _id: mongoose.trusted({ $gt: after._id }) }) })
      .sort({ _id: 1 })
      .limit(pageSize + 1);
    const page = found.slice(0, pageSize);
    const count = await Dispute.countDocuments(filter);
    await this.auditStaff(staff, AuditAction.DisputesListed, null, { results: page.length, ...(cursor && { nextPage: true }) });
    return { disputes: await Promise.all(page.map((dispute) => this.staffRowDto(dispute))), count, nextCursor: found.length > pageSize ? page.at(-1)!.publicId : null };
  }

  public async staffGet(staff: StaffSession, publicId: string) {
    const dispute = await Dispute.findOne({ publicId });
    if (!dispute) throw this.notFound();
    await this.auditStaff(staff, AuditAction.DisputeViewed, { type: AuditTargetType.Dispute, id: String(dispute._id) }, { dispute: dispute.publicId, reference: dispute.journalReference });
    return { dispute: await this.staffDto(dispute) };
  }

  // ----- Staff: provisional credit and resolution (D77) -----

  public async provisionalCredit(staff: StaffSession, publicId: string, body: IProvisionalCreditInput, key: string, answer: Answer): Promise<{ answer: IStoredAnswer; notificationId: string | null }> {
    return ledgerService.transaction(async (session) => {
      const scope = `staff:${staff.staffId}`;
      const requestHash = idempotencyService.requestHash("dispute-credit", { publicId, ...body });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return { answer: earlier, notificationId: null };

      const me = await this.liveStaff(staff, session);
      const dispute = await Dispute.findOne({ publicId }, null, { session });
      if (!dispute) throw this.notFound();
      if (dispute.status === DisputeStatus.ProvisionalCredit) throw new DisputeRefused(DisputeRefusal.AlreadyCredited, 409, "Provisional credit was already posted for this dispute. Nothing moved.");
      if (dispute.status !== DisputeStatus.Submitted) throw this.notOpen();
      const account = await this.openAccount(dispute, session);
      const provisional = await accountService.internalId(GlCode.DisputeProvisional, session);
      const journal = await this.postJournal(
        dispute,
        JournalType.DisputeCredit,
        "Provisional credit",
        `dispute-credit:${dispute._id}`,
        [
          { accountId: provisional, side: EntrySide.Debit, amountCents: dispute.amountCents },
          { accountId: account.id, side: EntrySide.Credit, amountCents: dispute.amountCents, description: `Provisional credit · dispute ${this.referenceOf(dispute)}` },
        ],
        staff,
        session,
      );
      await this.change(
        dispute,
        { status: DisputeStatus.ProvisionalCredit, provisionalCents: dispute.amountCents, provisionalJournalId: journal._id },
        { action: DisputeAction.ProvisionalCredit, staff, role: me.role, reason: body.reason, note: body.note },
        session,
      );
      await this.auditStaff(staff, AuditAction.DisputeProvisionalCredit, { type: AuditTargetType.Dispute, id: String(dispute._id) }, { dispute: dispute.publicId, amountCents: dispute.amountCents, journal: journal.reference }, body.reason, session);
      const notificationId = await notificationService.notify(
        {
          memberId: String(dispute.memberId),
          kind: NotificationKind.DisputeProvisionalCredit,
          title: "Provisional credit for your dispute",
          body: `${formatCents(dispute.amountCents)} is in your ${this.nameOf(account)} while we look into dispute ${this.referenceOf(dispute)}.`,
          link: { type: NotificationLinkType.Dispute, id: dispute.publicId },
          journalId: String(journal._id),
          withEmail: true,
        },
        session,
      );
      const after = (await Dispute.findById(dispute._id, null, { session }))!;
      const result = answer({ dispute: await this.staffDto(after, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return { answer: result, notificationId };
    });
  }

  public async resolve(staff: StaffSession, publicId: string, body: IResolveDisputeInput, key: string, answer: Answer): Promise<{ answer: IStoredAnswer; notificationId: string | null }> {
    return ledgerService.transaction(async (session) => {
      const scope = `staff:${staff.staffId}`;
      const requestHash = idempotencyService.requestHash("dispute-resolve", { publicId, ...body });
      const earlier = await this.earlier(scope, key, requestHash, session);
      if (earlier) return { answer: earlier, notificationId: null };

      const me = await this.liveStaff(staff, session);
      const dispute = await Dispute.findOne({ publicId }, null, { session });
      if (!dispute) throw this.notFound();
      if (!OPEN_STATUSES.includes(dispute.status)) throw this.notOpen();
      const hasCredit = dispute.status === DisputeStatus.ProvisionalCredit;
      const amount = dispute.amountCents;
      const ref = this.referenceOf(dispute);
      let journal: JournalRecord | null = null;
      let set: Partial<IDispute>;
      let notice: { kind: NotificationKind; title: string; body: string };
      if (body.outcome === DisputeOutcome.Member) {
        const loss = await accountService.internalId(GlCode.DisputeLoss, session);
        const account = await this.openAccount(dispute, session);
        const other: IPostEntry = hasCredit
          ? { accountId: await accountService.internalId(GlCode.DisputeProvisional, session), side: EntrySide.Credit, amountCents: amount }
          : { accountId: account.id, side: EntrySide.Credit, amountCents: amount, description: `Dispute credit · ${ref}` };
        journal = await this.postJournal(dispute, JournalType.DisputeResolution, "Dispute resolved", `dispute-resolve:${dispute._id}`, [{ accountId: loss, side: EntrySide.Debit, amountCents: amount }, other], staff, session);
        set = { status: DisputeStatus.ResolvedMember, resolutionJournalId: journal._id };
        notice = {
          kind: NotificationKind.DisputeResolvedForMember,
          title: "Dispute resolved in your favor",
          body: hasCredit ? `The ${formatCents(amount)} credit for dispute ${ref} is now final.` : `${formatCents(amount)} was credited to your ${this.nameOf(account)} for dispute ${ref}. This is final.`,
        };
      } else if (!hasCredit) {
        set = { status: DisputeStatus.ResolvedBank };
        notice = { kind: NotificationKind.DisputeClosed, title: "Dispute closed", body: `We reviewed dispute ${ref} and found the ${this.typeWord(dispute)} correct. Nothing changes in your account.` };
      } else {
        // Take the provisional credit back up to what is available now; the
        // rest is written off (D77, E19). Never below zero, never overdraft
        // protection: the ledger's own update checks the debit again.
        const account = await this.openAccount(dispute, session);
        const availableCents = Math.max(0, account.balanceCents - account.holdsCents);
        const takenBack = Math.min(availableCents, amount);
        const shortfall = amount - takenBack;
        const entries: IPostEntry[] = [
          ...(takenBack > 0 ? [{ accountId: account.id, side: EntrySide.Debit, amountCents: takenBack, description: `Provisional credit taken back · ${ref}` }] : []),
          ...(shortfall > 0 ? [{ accountId: await accountService.internalId(GlCode.DisputeLoss, session), side: EntrySide.Debit, amountCents: shortfall }] : []),
          { accountId: await accountService.internalId(GlCode.DisputeProvisional, session), side: EntrySide.Credit, amountCents: amount },
        ];
        journal = await this.postJournal(dispute, JournalType.DisputeReversal, "Provisional credit taken back", `dispute-resolve:${dispute._id}`, entries, staff, session);
        set = { status: DisputeStatus.ResolvedBank, resolutionJournalId: journal._id, takenBackCents: takenBack, shortfallCents: shortfall, availableAtResolutionCents: availableCents };
        notice = {
          kind: NotificationKind.DisputeClosed,
          title: "Dispute closed",
          body:
            takenBack > 0
              ? `We reviewed dispute ${ref} and found the ${this.typeWord(dispute)} correct. We took back ${formatCents(takenBack)} of the ${formatCents(amount)} provisional credit from your ${this.nameOf(account)}.`
              : `We reviewed dispute ${ref} and found the ${this.typeWord(dispute)} correct. The ${formatCents(amount)} provisional credit has ended; nothing was taken from your account.`,
        };
      }
      await this.change(dispute, { ...set, resolvedAt: new Date() }, { action: set.status === DisputeStatus.ResolvedMember ? DisputeAction.ResolvedMember : DisputeAction.ResolvedBank, staff, role: me.role, reason: body.reason, note: body.note, close: true }, session);
      await this.auditStaff(
        staff,
        AuditAction.DisputeResolved,
        { type: AuditTargetType.Dispute, id: String(dispute._id) },
        { dispute: dispute.publicId, outcome: body.outcome, amountCents: amount, ...(journal && { journal: journal.reference }), ...(set.takenBackCents !== undefined && { takenBackCents: set.takenBackCents, shortfallCents: set.shortfallCents }) },
        body.reason,
        session,
      );
      const notificationId = await notificationService.notify(
        { memberId: String(dispute.memberId), ...notice, link: { type: NotificationLinkType.Dispute, id: dispute.publicId }, journalId: journal ? String(journal._id) : null, withEmail: true },
        session,
      );
      const after = (await Dispute.findById(dispute._id, null, { session }))!;
      const result = answer({ dispute: await this.staffDto(after, session) });
      await idempotencyService.store(scope, key, requestHash, result, session);
      return { answer: result, notificationId };
    });
  }

  // ----- Audit of refusals -----

  public async auditMemberRefusal(member: MemberActor, reason: DisputeRefusal, details: Record<string, unknown> = {}) {
    return auditService.record({
      actor: { type: AuditActorType.Member, id: member.memberId },
      action: AuditAction.DisputeRefused,
      outcome: AuditOutcome.Failure,
      target: await this.refusalTarget(details),
      sessionId: member.sessionId,
      reason,
      details: { ...this.clip(details), at: "dispute" },
    });
  }

  public async auditStaffRefusal(staff: StaffSession, reason: DisputeRefusal, details: Record<string, unknown> = {}) {
    return auditService.record({
      actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
      action: AuditAction.DisputeActionRefused,
      outcome: AuditOutcome.Failure,
      target: await this.refusalTarget(details),
      sessionId: staff.sessionId,
      reason,
      details: { ...this.clip(details), at: "dispute" },
    });
  }

  // The dispute or the transaction a refusal is about, when it exists
  // (AUD-001); a made-up id or reference has none.
  private async refusalTarget(details: Record<string, unknown>) {
    const text = (value: unknown) => (typeof value === "string" && value.length <= 64 ? value : null);
    const dispute = text(details.dispute) && (await Dispute.findOne({ publicId: text(details.dispute) }, { _id: 1 }).lean());
    if (dispute) return { type: AuditTargetType.Dispute, id: String(dispute._id) };
    const journal = text(details.reference) && (await Journal.findOne({ reference: text(details.reference) }, { _id: 1 }).lean());
    return journal ? { type: AuditTargetType.Journal, id: String(journal._id) } : null;
  }

  // ----- For history rows -----

  // The disputes that count of these entries, by entry id.
  public async byEntries(entryIds: Types.ObjectId[]) {
    const found = await Dispute.find({ entryId: mongoose.trusted({ $in: entryIds }), counts: true }, { entryId: 1, publicId: 1, status: 1 }).lean();
    return new Map(found.map((dispute) => [String(dispute.entryId), { id: dispute.publicId, status: dispute.status }]));
  }

  // Why this member's debit can't be disputed now; null when it can (D76).
  public async eligibility(memberId: string, journal: JournalRecord, entry: EntryRecord, session?: ClientSession): Promise<DisputeRefused | null> {
    if (entry.side !== EntrySide.Debit || !DISPUTABLE_TYPES.includes(journal.type)) {
      return new DisputeRefused(DisputeRefusal.NotDisputable, 422, "Only money you sent to another member, to another bank or to a biller, and fees, can be disputed.");
    }
    if (STEPPED.includes(journal.type)) {
      const transfer = journal.relatedId ? await Transfer.findById(journal.relatedId, { status: 1, completedAt: 1 }, { session }).lean() : null;
      if (transfer?.status === TransferStatus.Returned) return this.cameBack();
      if (!transfer || transfer.status !== TransferStatus.Posted || !transfer.completedAt) {
        return new DisputeRefused(DisputeRefusal.NotYet, 422, "This payment can still come back from the other side, so it can't be disputed yet.");
      }
    }
    if (await Journal.exists({ reversesJournalId: journal._id }).session(session ?? null)) {
      return new DisputeRefused(DisputeRefusal.Reversed, 409, "This transaction was reversed, so the money already came back.");
    }
    const request = await ReversalRequest.findOne({ journalId: journal._id, active: true }, { status: 1 }, { session }).lean();
    if (request) {
      return request.status === ReversalStatus.Posted
        ? new DisputeRefused(DisputeRefusal.Reversed, 409, "This transaction was reversed, so the money already came back.")
        : new DisputeRefused(DisputeRefusal.ReversalPending, 409, `${config.app.shortName} is already reversing this transaction.`);
    }
    if (calendarDate.addDays(entry.effectiveDate, config.disputes.windowDays) < calendarDate.today()) {
      return new DisputeRefused(DisputeRefusal.TooLate, 422, `More than ${config.disputes.windowDays} days have passed since this transaction.`);
    }
    if (await Dispute.exists({ entryId: entry._id, counts: true }).session(session ?? null)) {
      return new DisputeRefused(DisputeRefusal.AlreadyDisputed, 409, "You already disputed this transaction.");
    }
    if ((await Dispute.countDocuments({ memberId, slot: mongoose.trusted({ $gte: 1 }) }).session(session ?? null)) >= config.disputes.maxOpen) return this.tooMany();
    return null;
  }

  // ----- Inside the transactions -----

  private async postJournal(dispute: DisputeDocument, type: JournalType, memo: string, idempotencyKey: string, entries: IPostEntry[], staff: StaffSession, session: ClientSession): Promise<JournalRecord> {
    try {
      const { journal } = await ledgerService.post({ type, memo, idempotencyKey, entries, initiator: { type: AuditActorType.Staff, id: staff.staffId }, relatedId: String(dispute._id) }, session);
      return journal.toObject() as JournalRecord;
    } catch (error) {
      if (error instanceof LedgerError && error.code === LedgerErrorCode.AccountNotOpen) throw this.accountNotOpen();
      throw error;
    }
  }

  // The dispute's own change, only from the state and revision read.
  private async change(dispute: DisputeDocument, set: Partial<IDispute>, step: { action: DisputeAction; staff: StaffSession; role: string; reason: string; note?: string | null; close?: boolean }, session: ClientSession) {
    const done = await Dispute.updateOne(
      { _id: dispute._id, status: dispute.status, revision: dispute.revision },
      {
        $set: set,
        ...(step.close && { $unset: { slot: 1 } }),
        $push: { history: { action: step.action, at: new Date(), by: { type: AuditActorType.Staff, id: step.staff.staffId, role: step.role }, reason: step.reason, note: step.note || null } },
        $inc: { revision: 1 },
      },
      { session },
    );
    if (!done.modifiedCount) throw this.notOpen();
  }

  private async openAccount(dispute: Pick<IDispute, "accountId">, session: ClientSession) {
    const account = await accountService.findById(dispute.accountId, session);
    if (!account || account.status !== AccountStatus.Open) throw this.accountNotOpen();
    return account;
  }

  // The staff member as they are now, in this transaction (as D75).
  private async liveStaff(staff: StaffSession, session: ClientSession) {
    const me = await staffService.findActiveById(staff.staffId, session);
    if (!me || !staffService.can(me.role, Permission.DisputesResolve)) throw new DisputeRefused(DisputeRefusal.InvalidRequest, 403, "Your role doesn't allow this.");
    return me;
  }

  private async freeSlot(memberId: string, session: ClientSession) {
    const used = new Set((await Dispute.find({ memberId, slot: mongoose.trusted({ $gte: 1 }) }, { slot: 1 }, { session }).lean()).map(({ slot }) => slot));
    for (let slot = 1; slot <= config.disputes.maxOpen; slot++) if (!used.has(slot)) return slot;
    return null;
  }

  // The member's own account and its debit entry of the journal.
  private async findEntry(memberId: string, accountPublicId: string, reference: string, session?: ClientSession) {
    const account = (await accountService.listForMember(memberId, session)).find(({ publicId }) => publicId === accountPublicId);
    if (!account) throw this.notFound();
    const journal = await Journal.findOne({ reference }, null, { session }).lean<JournalRecord>();
    if (!journal) throw this.notFound();
    const entry = await LedgerEntry.findOne({ journalId: journal._id, accountId: account._id }, null, { session }).lean<EntryRecord>();
    if (!entry) throw this.notFound();
    return { account, journal, entry };
  }

  private async earlier(scope: string, key: string, requestHash: string, session: ClientSession) {
    const stored = await idempotencyService.find(scope, key, session);
    if (!stored) return null;
    if (stored.requestHash !== requestHash) throw this.keyMismatch();
    return { status: stored.responseStatus, body: stored.responseBody };
  }

  private auditStaff(staff: StaffSession, action: AuditAction, target: { type: AuditTargetType; id: string } | null, details: Record<string, unknown>, reason: string | null = null, session?: ClientSession) {
    return auditService.record(
      { actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role }, action, outcome: AuditOutcome.Success, target, sessionId: staff.sessionId, reason, details },
      session,
    );
  }

  // ----- Answers -----

  public async memberDto(dispute: IDispute, session?: ClientSession): Promise<IMemberDisputeDto> {
    const account = await accountService.findById(dispute.accountId, session);
    return {
      id: dispute.publicId,
      reference: this.referenceOf(dispute),
      status: dispute.status,
      amountCents: dispute.amountCents,
      entryAmountCents: dispute.entryAmountCents,
      account: { id: account!.publicId!, type: account!.type, maskedNumber: accountService.maskedNumber(account!) },
      transaction: { reference: dispute.journalReference, type: dispute.journalType, date: dispute.entryDate, text: dispute.entryText },
      reason: dispute.reason,
      description: dispute.description,
      submittedAt: dispute.createdAt.toISOString(),
      provisionalCents: dispute.provisionalCents,
      takenBackCents: dispute.takenBackCents ?? null,
      resolvedAt: dispute.resolvedAt ? dispute.resolvedAt.toISOString() : null,
      steps: dispute.history.map(({ action, at }) => ({ action, at: at.toISOString() })),
      canWithdraw: dispute.status === DisputeStatus.Submitted,
    };
  }

  private async staffRowDto(dispute: IDispute) {
    const member = await Member.findById(dispute.memberId, { firstName: 1, lastName: 1, demoId: 1, publicId: 1 }).lean();
    return {
      id: dispute.publicId,
      reference: this.referenceOf(dispute),
      status: dispute.status,
      amountCents: dispute.amountCents,
      type: dispute.journalType,
      member: member ? { name: staffHoldService.shortName(`${member.firstName} ${member.lastName}`), memberNumber: this.maskNumber(memberService.memberNumber(member)) } : null,
      submittedAt: dispute.createdAt.toISOString(),
    };
  }

  private async staffDto(dispute: IDispute, session?: ClientSession) {
    const account = await accountService.findById(dispute.accountId, session);
    const member = await Member.findById(dispute.memberId, { firstName: 1, lastName: 1, demoId: 1, publicId: 1 }, { session }).lean();
    const entries = await LedgerEntry.find({ journalId: dispute.journalId }, null, { session }).sort({ _id: 1 }).lean();
    const accounts = await Promise.all(entries.map((entry) => accountService.findById(entry.accountId, session)));
    const staffIds = dispute.history.filter((step) => step.by.type === AuditActorType.Staff && step.by.id).map((step) => step.by.id!);
    const staff = await Staff.find({ _id: mongoose.trusted({ $in: staffIds.filter((id) => mongoose.isValidObjectId(id)) }) }, { name: 1 }, { session }).lean();
    const names = new Map(staff.map((each) => [String(each._id), staffHoldService.shortName(each.name)]));
    const isOpen = OPEN_STATUSES.includes(dispute.status);
    return {
      ...(await this.staffRowDto(dispute)),
      entryAmountCents: dispute.entryAmountCents,
      transaction: { reference: dispute.journalReference, type: dispute.journalType, date: dispute.entryDate, text: dispute.entryText },
      entries: entries.map((entry, index) => {
        const each = accounts[index];
        const isMember = each?.kind === AccountKind.Member;
        return { account: isMember ? this.capital(this.nameOf(each!)) : config.app.shortName, side: entry.side, amountCents: entry.amountCents };
      }),
      account: account ? { type: account.type, maskedNumber: accountService.maskedNumber(account), availableCents: Math.max(0, account.balanceCents - account.holdsCents), open: account.status === AccountStatus.Open } : null,
      memberId: member?.publicId ?? null,
      reason: dispute.reason,
      description: dispute.description,
      provisionalCents: dispute.provisionalCents,
      takenBackCents: dispute.takenBackCents ?? null,
      shortfallCents: dispute.shortfallCents ?? null,
      resolvedAt: dispute.resolvedAt ? dispute.resolvedAt.toISOString() : null,
      history: dispute.history.map((step) => ({
        action: step.action,
        at: step.at.toISOString(),
        by: step.by.type === AuditActorType.Staff ? (names.get(step.by.id ?? "") ?? "Staff") : "Member",
        reason: step.reason,
        note: step.by.type === AuditActorType.Staff ? step.note : null,
      })),
      canCredit: dispute.status === DisputeStatus.Submitted,
      canResolve: isOpen,
    };
  }

  // ----- Small things -----

  public referenceOf(dispute: Pick<IDispute, "publicId">) {
    return `DSP-${dispute.publicId.slice(0, 8).toUpperCase()}`;
  }

  // "to Velmorra Electric ••••4410", or "for Monthly service fee for November".
  private entryText(dispute: Pick<IDispute, "entryText">) {
    return /^To /.test(dispute.entryText) ? `to ${dispute.entryText.slice(3)}` : `for ${dispute.entryText}`;
  }

  private typeWord(dispute: Pick<IDispute, "journalType">) {
    return { [JournalType.Billpay]: "payment", [JournalType.Fee]: "fee" }[dispute.journalType as string] ?? "transfer";
  }

  private accountDto(account: AccountDocument) {
    return { id: account.publicId!, type: account.type, maskedNumber: accountService.maskedNumber(account) };
  }

  private nameOf(account: AccountDocument) {
    return `${account.type} ${accountService.maskedNumber(account)}`;
  }

  private capital(text: string) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  private maskNumber(number: string) {
    return `••••-${number.slice(-4)}`;
  }

  private clip(details: Record<string, unknown>) {
    return Object.fromEntries(Object.entries(details).map(([key, value]) => [key, typeof value === "string" ? value.slice(0, 64) : value]));
  }

  private notFound() {
    return new DisputeRefused(DisputeRefusal.NotFound, 404, "We couldn't find that.");
  }

  private notOpen() {
    return new DisputeRefused(DisputeRefusal.NotOpen, 409, "This dispute isn't open any more, or it changed meanwhile. Nothing moved.");
  }

  private accountNotOpen() {
    return new DisputeRefused(DisputeRefusal.AccountNotOpen, 422, "The member's account isn't open, so no money can move for this dispute now. Nothing moved.");
  }

  private cameBack() {
    return new DisputeRefused(DisputeRefusal.CameBack, 409, "This money already came back to your account.");
  }

  private tooMany() {
    return new DisputeRefused(DisputeRefusal.TooManyOpen, 422, `You can have at most ${config.disputes.maxOpen} disputes open at a time.`);
  }

  private keyMismatch() {
    return new DisputeRefused(DisputeRefusal.KeyMismatch, 422, "This request was already used for something else. Nothing changed.");
  }
}

export const disputeService = new DisputeService();
