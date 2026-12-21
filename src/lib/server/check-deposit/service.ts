import crypto from "node:crypto";
import mongoose, { ClientSession, Types } from "mongoose";
import { formatLongDate } from "../../../utils/date";
import { formatCents } from "../../../utils/money";
import { AccountStatus, GlCode } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import config from "../config";
import Hold from "../hold/entity";
import { HoldReason, HoldStatus } from "../hold/enum";
import { holdService } from "../hold/service";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { JobName } from "../job/enum";
import { EntrySide, JournalType, LedgerErrorCode } from "../ledger/enum";
import { LedgerError, onDuplicateRetry } from "../ledger/error";
import { IInitiator } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import Member from "../member/entity";
import { memberService } from "../member/service";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import { TransferRefusal, UsageKind } from "../transfer/enum";
import { TransferRefused } from "../transfer/error";
import { ITransferContext } from "../transfer/interface";
import { transferRules } from "../transfer/rules";
import { MEMBER_ROLE, StaffSession } from "../utils/auth";
import { calendarDate } from "../utils/calendar-date";
import { randomCode } from "../utils/random-code";
import { Check, CheckDeposit } from "./entity";
import { CheckDecisionRefusal, CheckDepositStatus, CheckRejectReason } from "./enum";
import { CheckDecisionRefused } from "./error";
import {
  CheckDepositDocument,
  IApproveCheckBody,
  ICheck,
  ICheckDepositDetailsDto,
  ICheckDepositDto,
  ICheckDepositPageDto,
  ICheckDto,
  IRejectCheckBody,
  IStaffCheckDetailsDto,
  IStaffCheckQueueDto,
  IStaffCheckRowDto,
  ISubmitCheckBody,
} from "./interface";
import { checkDepositRules } from "./rules";

const MEMO = "Mobile check deposit";
const COLLECTION_MEMO = "Check collected";
const WAITING = [CheckDepositStatus.Submitted, CheckDepositStatus.InReview];

// The words a member and a reviewer see for each reason (D66).
export const REJECT_REASON_TEXT: Record<CheckRejectReason, string> = {
  [CheckRejectReason.AmountMismatch]: "The amount doesn't match the check",
  [CheckRejectReason.NotEndorsed]: "The back of the check isn't endorsed",
  [CheckRejectReason.Duplicate]: "This check was already deposited",
  [CheckRejectReason.Other]: "We couldn't accept this check",
};

type Answer = (dto: ICheckDepositDto) => IStoredAnswer;
type StaffAnswer = (dto: IStaffCheckDetailsDto) => IStoredAnswer;

// Mobile check deposits (D63-D66, D101): the check made for the member and
// its submit, the staff review, and the jobs that release, collect and
// delete. Nothing is ever uploaded. Money moves
// only at approval and collection, through ledgerService, in one
// transaction with everything it causes, checked again inside it.
class CheckDepositService {
  // A check for this member to deposit: every value fixed now, on the
  // invented bank and payer (D101). Kept 24 hours unless a deposit takes it.
  public async makeCheck(memberId: string, sessionId: string, amountCents: number): Promise<ICheckDto | null> {
    return ledgerService.transaction(async (session) => {
      const member = await Member.findById(memberId, { firstName: 1, lastName: 1 }, { session }).lean();
      if (!member) return null;
      const { payer, bankId, unusedCheckMs } = config.checkDeposits;
      const bank = config.linkedAccounts.banks.find(({ id }) => id === bankId)!;
      const now = clock.now();
      const [check] = await Check.create(
        [
          {
            publicId: this.newId(),
            memberId,
            payee: `${member.firstName} ${member.lastName}`,
            amountCents,
            checkNumber: String(crypto.randomInt(1001, 10_000)),
            writtenOn: calendarDate.of(now),
            bankName: bank.name,
            routingNumber: bank.routingNumber,
            payer,
            accountNumber: String(crypto.randomInt(0, 10_000_000_000)).padStart(10, "0"),
            backNumber: String(crypto.randomInt(10_000_000, 100_000_000)),
            createdAt: now,
            deleteAfter: new Date(now.getTime() + unusedCheckMs),
          },
        ],
        { session },
      );
      await auditService.record(
        {
          actor: { type: AuditActorType.Member, id: memberId, role: MEMBER_ROLE },
          action: AuditAction.CheckCreated,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.Check, id: check.id },
          sessionId,
          details: { amountCents },
        },
        session,
      );
      return this.checkDto(check);
    });
  }

  // The checks this member can still deposit, newest first: made in the last
  // 24 hours, or in a deposit that was rejected.
  public async checks(memberId: string): Promise<ICheckDto[]> {
    const held = await CheckDeposit.find({ memberId, holdsCheck: true }, { checkId: 1 }).lean();
    const checks = await Check.find({ memberId, _id: mongoose.trusted({ $nin: held.map(({ checkId }) => checkId) }), $or: this.notExpired(clock.now()) })
      .sort({ createdAt: -1, _id: -1 })
      .limit(config.checkDeposits.checksShown)
      .lean();
    return checks.map((check) => this.checkDto(check));
  }

  // Submit moves no money and places no hold: the deposit waits for a
  // reviewer (D63). The day's limit counts it now, inside the transaction,
  // and the check is this deposit's until it is rejected (D101). The amount
  // is the member's own: a reviewer compares it with the check.
  public async submit(body: ISubmitCheckBody, context: ITransferContext, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction(async (session) => {
      const { memberId, sessionId, key } = context;
      const requestHash = idempotencyService.requestHash("check-deposit", body);
      const stored = await idempotencyService.find(this.scope(memberId), key, session);
      if (stored) {
        if (stored.requestHash !== requestHash) throw this.keyUsed();
        return { status: stored.responseStatus, body: stored.responseBody };
      }
      // After 48 hours the stored answer is gone; the deposit keeps the key.
      const earlier = await CheckDeposit.findOne({ memberId, idempotencyKey: key }, null, { session });
      if (earlier) {
        if (earlier.requestHash !== requestHash) throw this.keyUsed();
        return answer(await this.toDto(earlier, session));
      }
      const now = clock.now();
      const today = calendarDate.of(now);
      await transferRules.activeMember(memberId, session);
      const check = await Check.findOne({ memberId, publicId: body.checkId, $or: this.notExpired(now) }, null, { session });
      // Someone else's, unknown or expired: all the same (SEC-009).
      if (!check) throw new TransferRefused(TransferRefusal.CheckNotFound, 404, "We couldn't find that.");
      const [account] = await transferRules.ownAccounts(memberId, [body.accountId], session, ["accountId"]);
      transferRules.checkOpen(account, "accountId");
      const { perCheckCents, perDayCents } = config.checkDeposits;
      if (body.amountCents > perCheckCents) {
        throw new TransferRefused(TransferRefusal.OverTransferLimit, 422, `A check can be up to ${formatCents(perCheckCents)}. Nothing was deposited.`, { field: "amountCents", limitCents: perCheckCents });
      }
      if (await CheckDeposit.exists({ checkId: check._id, holdsCheck: true }).session(session)) {
        throw new TransferRefused(TransferRefusal.CheckUsed, 409, "This check is already in a deposit. Nothing was deposited.", { field: "checkId" });
      }
      const usage = await transferRules.usageOn(today, memberId, UsageKind.CheckDeposit, session);
      const leftTodayCents = checkDepositRules.leftToday(usage?.sentCents ?? 0);
      if (body.amountCents > leftTodayCents) {
        throw new TransferRefused(TransferRefusal.OverDailyLimit, 422, `You can deposit ${formatCents(leftTodayCents)} more in checks today (up to ${formatCents(perDayCents)} a day). Nothing was deposited.`, {
          field: "amountCents",
          leftTodayCents,
          limitCents: perDayCents,
        });
      }
      await transferRules.countOn(today, memberId, UsageKind.CheckDeposit, body.amountCents, session);
      const by = { type: AuditActorType.Member, id: memberId };
      // The unique index has the last word on two submits at once: the second
      // starts over and finds the first.
      const [deposit] = await onDuplicateRetry("This check was deposited at the same moment", () =>
        CheckDeposit.create(
          [
            {
              publicId: this.newId(),
              memberId,
              accountId: account._id,
              amountCents: body.amountCents,
              checkId: check._id,
              holdsCheck: true,
              status: CheckDepositStatus.Submitted,
              submittedAt: now,
              submittedOn: today,
              idempotencyKey: key,
              requestHash,
              revision: 0,
              history: [{ status: CheckDepositStatus.Submitted, at: now, by }],
              createdAt: now,
            },
          ],
          { session },
        ),
      );
      // Kept with the deposit for good, and out of the job's reach.
      const { matchedCount } = await Check.updateOne({ _id: check._id }, { $set: { deleteAfter: null } }, { session });
      if (matchedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The check was deleted at the same moment");
      await notificationService.notify(
        {
          memberId,
          kind: NotificationKind.CheckDepositSubmitted,
          title: "Check deposit submitted",
          body: `We received your check deposit of ${formatCents(body.amountCents)} to your ${transferRules.nameOf(account)}. We'll review it and let you know.`,
          link: { type: NotificationLinkType.CheckDeposit, id: deposit.publicId },
        },
        session,
      );
      await this.audit(AuditAction.CheckDepositSubmitted, deposit, { ...by, role: MEMBER_ROLE }, session, sessionId, { amountCents: body.amountCents, accountId: account.id });
      const result = answer(await this.toDto(deposit, session));
      await idempotencyService.store(this.scope(memberId), key, requestHash, result, session);
      return result;
    });
  }

  public async list(memberId: string): Promise<ICheckDepositPageDto> {
    const deposits = await CheckDeposit.find({ memberId }).sort({ createdAt: -1, _id: -1 }).limit(100);
    const today = calendarDate.of(clock.now());
    const usage = await transferRules.usageOn(today, memberId, UsageKind.CheckDeposit);
    const own = await accountService.listForMember(memberId);
    return {
      deposits: await Promise.all(deposits.map((deposit) => this.toDto(deposit, undefined, own))),
      leftTodayCents: checkDepositRules.leftToday(usage?.sentCents ?? 0),
      perCheckCents: config.checkDeposits.perCheckCents,
      perDayCents: config.checkDeposits.perDayCents,
    };
  }

  // The member's own deposit only; another member's is not found (§9).
  public async details(memberId: string, publicId: string): Promise<ICheckDepositDetailsDto | null> {
    const deposit = await CheckDeposit.findOne({ memberId, publicId });
    return deposit ? { ...(await this.toDto(deposit)), check: await this.checkOf(deposit) } : null;
  }

  // ----- Staff (D66) -----

  public async waiting(): Promise<number> {
    return CheckDeposit.countDocuments({ status: mongoose.trusted({ $in: WAITING }) });
  }

  // Oldest first, paged.
  public async queue(staff: StaffSession, page: number): Promise<IStaffCheckQueueDto> {
    const { pageSize } = config.checkDeposits;
    const filter = { status: mongoose.trusted({ $in: WAITING }) };
    const waiting = await CheckDeposit.countDocuments(filter);
    const pages = Math.max(1, Math.ceil(waiting / pageSize));
    const current = Math.min(Math.max(1, page), pages);
    const deposits = await CheckDeposit.find(filter)
      .sort({ submittedAt: 1, _id: 1 })
      .skip((current - 1) * pageSize)
      .limit(pageSize);
    return { deposits: await Promise.all(deposits.map((deposit) => this.row(deposit, staff))), waiting, page: current, pages };
  }

  public async staffDetails(staff: StaffSession, publicId: string, session?: ClientSession): Promise<IStaffCheckDetailsDto | null> {
    const deposit = await CheckDeposit.findOne({ publicId }, null, { session });
    return deposit ? this.staffDto(deposit, staff, session) : null;
  }

  // Staff reads of a member's deposits are recorded (D79): the queue and one
  // deposit with its check. Not inside a transaction: nothing changes.
  public async auditStaffRead(staff: StaffSession, action: AuditAction, publicId: string | null, details: Record<string, unknown>) {
    const deposit = publicId ? await CheckDeposit.findOne({ publicId }, { _id: 1, memberId: 1 }).lean() : null;
    await auditService.record({
      actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
      action,
      outcome: AuditOutcome.Success,
      target: deposit ? { type: AuditTargetType.CheckDeposit, id: String(deposit._id) } : null,
      sessionId: staff.sessionId,
      details: { ...(publicId && { deposit: publicId.slice(0, 8) }), ...details },
    });
  }

  // Opening a deposit claims it for 30 minutes (D66). The reviewer who has
  // it extends it; someone else gets it read only until it runs out.
  public async claim(staff: StaffSession, publicId: string): Promise<IStaffCheckDetailsDto> {
    return ledgerService.transaction(async (session) => {
      const deposit = await this.found(publicId, session);
      const now = clock.now();
      if (!WAITING.includes(deposit.status)) throw this.refusal(CheckDecisionRefusal.AlreadyDecided);
      if (this.claimedByOther(deposit, staff, now)) throw this.refusal(CheckDecisionRefusal.ClaimedByOther, { claimedBy: deposit.claim!.staffName });
      const isNew = deposit.status !== CheckDepositStatus.InReview || !this.isMine(deposit, staff, now);
      const claim = { staffId: new Types.ObjectId(staff.staffId), staffName: staff.name, at: isNew ? now : deposit.claim!.at, until: new Date(now.getTime() + config.checkDeposits.claimMs) };
      await this.change(
        deposit,
        { status: CheckDepositStatus.InReview, claim },
        isNew ? { status: CheckDepositStatus.InReview, at: now, by: { type: AuditActorType.Staff, id: staff.staffId } } : null,
        session,
      );
      await this.staffAudit(AuditAction.CheckDepositClaimed, deposit, staff, session, { until: claim.until.toISOString(), isNew });
      return this.staffDto(deposit, staff, session);
    });
  }

  // E5: one transaction, with the state checked inside it: claimed by this
  // reviewer, the amount read equal to the check's and the member's (D101),
  // the account open, the member active and the per-check limit. Dated the day it really posts.
  public async approve(staff: StaffSession, publicId: string, body: IApproveCheckBody, key: string, answer: StaffAnswer): Promise<{ answer: IStoredAnswer; notificationId: string | null }> {
    return ledgerService.transaction(async (session) => {
      const scope = `staff:${staff.staffId}`;
      const requestHash = idempotencyService.requestHash("check-approve", { publicId, ...body });
      const stored = await idempotencyService.find(scope, key, session);
      if (stored) {
        if (stored.requestHash !== requestHash) throw this.refusal(CheckDecisionRefusal.KeyMismatch);
        return { answer: { status: stored.responseStatus, body: stored.responseBody }, notificationId: null };
      }
      const deposit = await this.found(publicId, session);
      const now = clock.now();
      this.checkDecidable(deposit, staff, now);
      const check = await this.checkOf(deposit, session);
      if (body.amountCents !== check.amountCents || body.amountCents !== deposit.amountCents) throw this.refusal(CheckDecisionRefusal.AmountMismatch, { field: "amountCents" });
      if (deposit.amountCents > config.checkDeposits.perCheckCents) throw this.refusal(CheckDecisionRefusal.OverCheckLimit);
      if (!(await memberService.findActiveById(String(deposit.memberId), session))) throw this.refusal(CheckDecisionRefusal.MemberNotActive);
      const account = await accountService.findById(deposit.accountId, session);
      if (!account || account.status !== AccountStatus.Open) throw this.refusal(CheckDecisionRefusal.AccountNotOpen);

      const by: IInitiator = { type: AuditActorType.Staff, id: staff.staffId };
      const bankingDay = checkDepositRules.bankingDayOf(now);
      const { firstCents, firstReleaseOn, restCents, secondReleaseOn } = checkDepositRules.holdsOf(deposit.amountCents, bankingDay);
      const { journal } = await ledgerService.post(
        {
          type: JournalType.CheckDeposit,
          memo: MEMO,
          initiator: by,
          idempotencyKey: `check-deposit:${deposit.id}`,
          relatedId: deposit.id,
          entries: [
            { accountId: await accountService.internalId(GlCode.CheckClearing, session), side: EntrySide.Debit, amountCents: deposit.amountCents },
            { accountId: account.id, side: EntrySide.Credit, amountCents: deposit.amountCents, description: MEMO },
          ],
        },
        session,
      );
      const holds = [await holdService.place({ accountId: account.id, amountCents: firstCents, reason: HoldReason.CheckDeposit, placedBy: by, releaseOn: firstReleaseOn, relatedId: deposit.id }, session)];
      if (restCents > 0) holds.push(await holdService.place({ accountId: account.id, amountCents: restCents, reason: HoldReason.CheckDeposit, placedBy: by, releaseOn: secondReleaseOn, relatedId: deposit.id }, session));
      await this.change(
        deposit,
        {
          status: CheckDepositStatus.Approved,
          claim: null,
          reviewedAmountCents: body.amountCents,
          decidedBy: new Types.ObjectId(staff.staffId),
          decidedByName: staff.name,
          decidedAt: now,
          bankingDay,
          firstReleaseOn,
          secondReleaseOn,
          journalId: journal._id,
          holdIds: holds.map(({ _id }) => _id),
        },
        { status: CheckDepositStatus.Approved, at: now, by },
        session,
      );
      const rest = restCents > 0 ? ` and the other ${formatCents(restCents)} on ${formatLongDate(secondReleaseOn)}` : "";
      const notificationId = await notificationService.notify(
        {
          memberId: String(deposit.memberId),
          kind: NotificationKind.CheckDepositApproved,
          title: "Check deposit approved",
          body: `Your check deposit of ${formatCents(deposit.amountCents)} to your ${transferRules.nameOf(account)} was approved. ${formatCents(firstCents)} is available on ${formatLongDate(firstReleaseOn)}${rest}.`,
          link: { type: NotificationLinkType.CheckDeposit, id: deposit.publicId },
          journalId: String(journal._id),
          withEmail: true,
        },
        session,
      );
      await this.staffAudit(AuditAction.CheckDepositApproved, deposit, staff, session, { amountCents: deposit.amountCents, bankingDay, firstReleaseOn, secondReleaseOn, journalId: String(journal._id), notificationId });
      const result = answer(await this.staffDto(deposit, staff, session));
      await idempotencyService.store(scope, key, requestHash, result, session);
      return { answer: result, notificationId };
    });
  }

  // No money and no hold; the day's limit gets the amount back and the check
  // can be deposited again (D101). The member sees the reason, never the
  // note (D66).
  public async reject(staff: StaffSession, publicId: string, body: IRejectCheckBody): Promise<{ details: IStaffCheckDetailsDto; notificationId: string }> {
    return ledgerService.transaction(async (session) => {
      const deposit = await this.found(publicId, session);
      const now = clock.now();
      this.checkDecidable(deposit, staff, now);
      const by = { type: AuditActorType.Staff, id: staff.staffId };
      await this.change(
        deposit,
        { status: CheckDepositStatus.Rejected, holdsCheck: false, claim: null, rejectReason: body.reason, staffNote: body.note?.trim() || null, decidedBy: new Types.ObjectId(staff.staffId), decidedByName: staff.name, decidedAt: now },
        { status: CheckDepositStatus.Rejected, at: now, by },
        session,
      );
      await transferRules.giveBackOn(deposit.submittedOn, String(deposit.memberId), UsageKind.CheckDeposit, deposit.amountCents, session);
      const notificationId = await notificationService.notify(
        {
          memberId: String(deposit.memberId),
          kind: NotificationKind.CheckDepositRejected,
          title: "Check deposit not accepted",
          body: `Your check deposit of ${formatCents(deposit.amountCents)} wasn't accepted: ${REJECT_REASON_TEXT[body.reason].toLowerCase()}. No money was added.`,
          link: { type: NotificationLinkType.CheckDeposit, id: deposit.publicId },
          withEmail: true,
        },
        session,
      );
      await this.staffAudit(AuditAction.CheckDepositRejected, deposit, staff, session, { reason: body.reason, hasNote: Boolean(body.note?.trim()), notificationId });
      return { details: await this.staffDto(deposit, staff, session), notificationId };
    });
  }

  // ----- Jobs (D64, D65, D101) -----

  // Approved deposits whose collection day has come.
  public async dueCollections(now: Date): Promise<string[]> {
    const found = await CheckDeposit.find({ status: CheckDepositStatus.Approved, collectionJournalId: null, secondReleaseOn: mongoose.trusted({ $lte: calendarDate.of(now) }) }, { _id: 1 })
      .sort({ _id: 1 })
      .lean();
    return found.map(({ _id }) => String(_id));
  }

  // EXTERNAL_SETTLEMENT_SIM → CHECK_CLEARING, once per deposit (D65).
  public async collect(id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const deposit = await CheckDeposit.findOne({ _id: id, status: CheckDepositStatus.Approved, collectionJournalId: null }, null, { session });
      const now = clock.now();
      if (!deposit || calendarDate.of(now) < deposit.secondReleaseOn!) return false;
      const by: IInitiator = { type: AuditActorType.Job, id: JobName.CheckCollection };
      const { journal } = await ledgerService.post(
        {
          type: JournalType.CheckCollection,
          memo: COLLECTION_MEMO,
          initiator: by,
          idempotencyKey: `check-collection:${deposit.id}`,
          relatedId: deposit.id,
          entries: [
            { accountId: await accountService.internalId(GlCode.ExternalSettlement, session), side: EntrySide.Debit, amountCents: deposit.amountCents },
            { accountId: await accountService.internalId(GlCode.CheckClearing, session), side: EntrySide.Credit, amountCents: deposit.amountCents },
          ],
        },
        session,
      );
      await this.change(deposit, { collectionJournalId: journal._id, collectedAt: now }, null, session);
      await this.audit(AuditAction.CheckDepositCollected, deposit, by, session, undefined, { journalId: String(journal._id) });
      return true;
    });
  }

  // Check deposit holds whose day has come (hold-release, D64).
  public async dueHoldReleases(now: Date): Promise<string[]> {
    const found = await Hold.find({ reason: HoldReason.CheckDeposit, status: HoldStatus.Active, releaseOn: mongoose.trusted({ $lte: calendarDate.of(now) }) }, { _id: 1 })
      .sort({ _id: 1 })
      .lean();
    return found.map(({ _id }) => String(_id));
  }

  public async releaseHold(id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const hold = await Hold.findOne({ _id: id, reason: HoldReason.CheckDeposit, status: HoldStatus.Active }, null, { session }).lean();
      if (!hold || calendarDate.of(clock.now()) < hold.releaseOn!) return false;
      const ended = await holdService.release(id, { type: AuditActorType.Job, id: JobName.HoldRelease }, session, String(hold.relatedId));
      return Boolean(ended);
    });
  }

  // Checks no deposit took within 24 hours (D101).
  public async dueUnusedChecks(now: Date): Promise<string[]> {
    const found = await Check.find({ deleteAfter: mongoose.trusted({ $lte: now }) }, { _id: 1 }).sort({ _id: 1 }).lean();
    return found.map(({ _id }) => String(_id));
  }

  public async deleteUnusedCheck(id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      // Not when a deposit took it since the list was made.
      const { deletedCount } = await Check.deleteOne({ _id: id, deleteAfter: mongoose.trusted({ $lte: clock.now() }) }, { session });
      if (deletedCount !== 1) return false;
      await auditService.record(
        {
          actor: { type: AuditActorType.Job, id: JobName.UnusedChecks },
          action: AuditAction.CheckDeleted,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.Check, id },
        },
        session,
      );
      return true;
    });
  }

  // ----- Helpers -----

  private notExpired(now: Date) {
    return [{ deleteAfter: null }, { deleteAfter: mongoose.trusted({ $gt: now }) }];
  }

  private async checkOf(deposit: CheckDepositDocument, session?: ClientSession): Promise<ICheckDto> {
    const check = await Check.findById(deposit.checkId, null, { session }).lean();
    if (!check) throw new Error("A check deposit has no check");
    return this.checkDto(check);
  }

  // The same check's last rejected deposit before this one.
  private async earlierRejection(deposit: CheckDepositDocument, session?: ClientSession) {
    const earlier = await CheckDeposit.findOne(
      { checkId: deposit.checkId, status: CheckDepositStatus.Rejected, _id: mongoose.trusted({ $ne: deposit._id }), submittedAt: mongoose.trusted({ $lte: deposit.submittedAt }) },
      { publicId: 1, decidedAt: 1 },
      { session },
    )
      .sort({ submittedAt: -1, _id: -1 })
      .lean();
    return earlier && { id: earlier.publicId, rejectedOn: calendarDate.of(earlier.decidedAt!) };
  }

  private async found(publicId: string, session: ClientSession): Promise<CheckDepositDocument> {
    const deposit = await CheckDeposit.findOne({ publicId }, null, { session });
    if (!deposit) throw this.refusal(CheckDecisionRefusal.NotFound);
    return deposit;
  }

  private checkDecidable(deposit: CheckDepositDocument, staff: StaffSession, now: Date) {
    if (!WAITING.includes(deposit.status)) throw this.refusal(CheckDecisionRefusal.AlreadyDecided);
    if (this.claimedByOther(deposit, staff, now)) throw this.refusal(CheckDecisionRefusal.ClaimedByOther, { claimedBy: deposit.claim!.staffName });
    if (!this.isMine(deposit, staff, now)) throw this.refusal(CheckDecisionRefusal.NotClaimed);
  }

  private isMine(deposit: CheckDepositDocument, staff: StaffSession, now: Date) {
    return deposit.status === CheckDepositStatus.InReview && Boolean(deposit.claim) && String(deposit.claim!.staffId) === staff.staffId && deposit.claim!.until > now;
  }

  private claimedByOther(deposit: CheckDepositDocument, staff: StaffSession, now: Date) {
    return deposit.status === CheckDepositStatus.InReview && Boolean(deposit.claim) && String(deposit.claim!.staffId) !== staff.staffId && deposit.claim!.until > now;
  }

  // Only from the revision that was read: two reviewers, or one twice, at
  // the same moment can't both change it. The loser starts over and decides
  // again from what the winner left.
  private async change(deposit: CheckDepositDocument, set: Record<string, unknown>, step: { status: CheckDepositStatus; at: Date; by: { type: string; id?: string | null } } | null, session: ClientSession) {
    const { modifiedCount } = await CheckDeposit.updateOne(
      { _id: deposit._id, revision: deposit.revision },
      { $set: set, $inc: { revision: 1 }, ...(step && { $push: { history: step } }) },
      { session },
    );
    if (modifiedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The deposit changed at the same moment");
    Object.assign(deposit, set, { revision: deposit.revision + 1 });
    if (step) deposit.history.push({ ...step, by: { type: step.by.type, id: step.by.id ?? null } });
  }

  public async toDto(deposit: CheckDepositDocument, session?: ClientSession, own?: AccountDocument[]): Promise<ICheckDepositDto> {
    const accounts = own ?? (await accountService.listForMember(String(deposit.memberId), session));
    const account = accounts.find(({ _id }) => String(_id) === String(deposit.accountId));
    const firstReleaseCents = deposit.status === CheckDepositStatus.Approved ? Math.min(deposit.amountCents, config.checkDeposits.firstReleaseCents) : null;
    return {
      id: deposit.publicId,
      status: deposit.status,
      amountCents: deposit.amountCents,
      account: { id: account?.publicId ?? "", type: account!.type, maskedNumber: account ? accountService.maskedNumber(account) : "" },
      submittedAt: deposit.submittedAt.toISOString(),
      steps: deposit.history.filter((step, index, all) => index === 0 || step.status !== all[index - 1].status).map(({ status, at }) => ({ status, at: at.toISOString() })),
      rejectReason: deposit.rejectReason,
      firstReleaseOn: deposit.firstReleaseOn,
      firstReleaseCents,
      secondReleaseOn: firstReleaseCents !== null && deposit.amountCents > firstReleaseCents ? deposit.secondReleaseOn : null,
    };
  }

  private async row(deposit: CheckDepositDocument, staff: StaffSession, session?: ClientSession): Promise<IStaffCheckRowDto> {
    const now = clock.now();
    const member = await Member.findById(deposit.memberId, { firstName: 1, lastName: 1, demoId: 1 }, { session }).lean();
    const account = await accountService.findById(deposit.accountId, session);
    const isClaimed = deposit.status === CheckDepositStatus.InReview && deposit.claim && deposit.claim.until > now;
    return {
      id: deposit.publicId,
      amountCents: deposit.amountCents,
      accountType: account!.type,
      memberName: member ? memberService.maskedName(member) : "",
      memberNumber: member ? `••••-${memberService.memberNumber(member).slice(-4)}` : "",
      submittedAt: deposit.submittedAt.toISOString(),
      status: isClaimed || !WAITING.includes(deposit.status) ? deposit.status : CheckDepositStatus.Submitted,
      claim: isClaimed ? { staffName: deposit.claim!.staffName, since: deposit.claim!.at.toISOString(), isMine: String(deposit.claim!.staffId) === staff.staffId } : null,
      wasRejected: Boolean(await this.earlierRejection(deposit, session)),
    };
  }

  private async staffDto(deposit: CheckDepositDocument, staff: StaffSession, session?: ClientSession): Promise<IStaffCheckDetailsDto> {
    const row = await this.row(deposit, staff, session);
    const account = (await accountService.findById(deposit.accountId, session))!;
    const recent = await CheckDeposit.find({ memberId: deposit.memberId, _id: mongoose.trusted({ $ne: deposit._id }) }, null, { session })
      .sort({ submittedAt: -1 })
      .limit(config.checkDeposits.recentShown)
      .lean();
    return {
      ...row,
      account: { type: account.type, maskedNumber: accountService.maskedNumber(account), status: account.status },
      check: await this.checkOf(deposit, session),
      earlierRejection: await this.earlierRejection(deposit, session),
      recent: recent.map((each) => ({ id: each.publicId, amountCents: each.amountCents, status: each.status, submittedAt: each.submittedAt.toISOString(), rejectReason: each.rejectReason })),
      canDecide: this.isMine(deposit, staff, clock.now()),
      reviewedAmountCents: deposit.reviewedAmountCents,
      rejectReason: deposit.rejectReason,
      staffNote: deposit.staffNote,
      decidedAt: deposit.decidedAt?.toISOString() ?? null,
      decidedBy: deposit.decidedByName,
      bankingDay: deposit.bankingDay,
      firstReleaseOn: deposit.firstReleaseOn,
      secondReleaseOn: deposit.secondReleaseOn,
      collectedAt: deposit.collectedAt?.toISOString() ?? null,
    };
  }

  private checkDto(check: ICheck): ICheckDto {
    const { publicId, payee, amountCents, checkNumber, writtenOn, bankName, routingNumber, payer, accountNumber, backNumber } = check;
    return { id: publicId, payee, amountCents, number: checkNumber, writtenOn, bankName, routingNumber, payer, accountNumber, backNumber };
  }

  private refusal(reason: CheckDecisionRefusal, details: Record<string, unknown> = {}) {
    const answers: Record<CheckDecisionRefusal, [number, string]> = {
      [CheckDecisionRefusal.NotFound]: [404, "We couldn't find that."],
      [CheckDecisionRefusal.ClaimedByOther]: [409, `${details.claimedBy ?? "Another reviewer"} is reviewing this deposit. You can look, not decide.`],
      [CheckDecisionRefusal.NotClaimed]: [409, "Open the deposit again to review it: your 30 minutes ran out."],
      [CheckDecisionRefusal.AlreadyDecided]: [409, "This deposit was already decided."],
      [CheckDecisionRefusal.AmountMismatch]: [422, "The amount you read, the amount on the check and the member's amount have to be the same. Read it again, or reject the deposit with “The amount doesn't match the check”."],
      [CheckDecisionRefusal.AccountNotOpen]: [422, "The member's account isn't open. Reject the deposit."],
      [CheckDecisionRefusal.MemberNotActive]: [422, "The membership isn't active. Reject the deposit."],
      [CheckDecisionRefusal.OverCheckLimit]: [422, "This check is over the per-check limit. Reject the deposit."],
      [CheckDecisionRefusal.KeyMismatch]: [422, "This request was already used for something else. Nothing changed."],
    };
    const [status, message] = answers[reason];
    return new CheckDecisionRefused(reason, status, message, details);
  }

  private async audit(action: AuditAction, deposit: CheckDepositDocument, by: IInitiator & { role?: string }, session: ClientSession, sessionId?: string, details: Record<string, unknown> = {}) {
    await auditService.record(
      {
        actor: { type: by.type, id: by.id ?? null, ...(by.role && { role: by.role }) },
        action,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.CheckDeposit, id: deposit.id },
        ...(sessionId && { sessionId }),
        details,
      },
      session,
    );
  }

  private staffAudit(action: AuditAction, deposit: CheckDepositDocument, staff: StaffSession, session: ClientSession, details: Record<string, unknown> = {}) {
    return auditService.record(
      {
        actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
        action,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.CheckDeposit, id: deposit.id },
        sessionId: staff.sessionId,
        details,
      },
      session,
    );
  }

  public auditRefusal(staff: StaffSession, action: AuditAction, publicId: string, reason: string) {
    return auditService.record({
      actor: { type: AuditActorType.Staff, id: staff.staffId, role: staff.role },
      action,
      outcome: AuditOutcome.Failure,
      target: { type: AuditTargetType.CheckDeposit, id: publicId },
      sessionId: staff.sessionId,
      reason,
    });
  }

  private keyUsed() {
    return new TransferRefused(TransferRefusal.KeyMismatch, 422, "This request was already used for something else. Nothing was deposited.");
  }

  private newId() {
    return randomCode(config.accounts.publicIdAlphabet, config.checkDeposits.publicIdLength);
  }

  private scope(memberId: string) {
    return `member:${memberId}`;
  }
}

export const checkDepositService = new CheckDepositService();
