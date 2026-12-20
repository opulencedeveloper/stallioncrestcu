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
import { LedgerError } from "../ledger/error";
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
import { CheckImage, CheckDeposit } from "./entity";
import { CheckDecisionRefusal, CheckDepositStatus, CheckImageSide, CheckRejectReason } from "./enum";
import { CheckDecisionRefused } from "./error";
import { checkImageStore } from "./image";
import {
  CheckDepositDocument,
  CheckImageDocument,
  IApproveCheckBody,
  ICheckDepositDto,
  ICheckDepositPageDto,
  ICheckImageDto,
  IRejectCheckBody,
  IStaffCheckDetailsDto,
  IStaffCheckQueueDto,
  IStaffCheckRowDto,
  ISubmitCheckBody,
} from "./interface";
import { checkDepositRules } from "./rules";

const MEMO = "Mobile check deposit";
const COLLECTION_MEMO = "Check collected";
// Until a decision dates them: kept while the deposit waits.
const KEPT = new Date("9999-12-31T00:00:00.000Z");
const DAY_MS = 86_400_000;
const WAITING = [CheckDepositStatus.Submitted, CheckDepositStatus.InReview];

// The words a member and a reviewer see for each reason (D66).
export const REJECT_REASON_TEXT: Record<CheckRejectReason, string> = {
  [CheckRejectReason.ImageUnreadable]: "The picture of the check couldn't be read",
  [CheckRejectReason.AmountMismatch]: "The amount doesn't match the check",
  [CheckRejectReason.NotEndorsed]: "The back of the check isn't endorsed",
  [CheckRejectReason.NotSample]: "It isn't the Stallion Crest sample check",
  [CheckRejectReason.Duplicate]: "This check was already deposited",
  [CheckRejectReason.Other]: "We couldn't accept this check",
};

type Answer = (dto: ICheckDepositDto) => IStoredAnswer;
type StaffAnswer = (dto: IStaffCheckDetailsDto) => IStoredAnswer;

// Mobile check deposits (D63-D66): the member's images and submit, the
// staff review, and the jobs that release, collect and delete. Money moves
// only at approval and collection, through ledgerService, in one
// transaction with everything it causes, checked again inside it.
class CheckDepositService {
  // One image in its own request (D63). Read, checked and re-encoded before
  // anything is stored; the file and its record are kept for 24 hours
  // unless a deposit takes them.
  public async upload(memberId: string, sessionId: string, side: CheckImageSide, bytes: Buffer): Promise<ICheckImageDto> {
    const { jpeg, width, height, sha256 } = await checkImageStore.clean(bytes);
    const now = clock.now();
    const deleteAfter = new Date(now.getTime() + config.checkDeposits.unsubmittedImageMs);
    const fileId = await checkImageStore.save(jpeg, deleteAfter);
    try {
      const [image] = await CheckImage.create([
        { publicId: this.newId(), memberId, side, fileId, sha256, receivedBytes: bytes.length, width, height, depositId: null, uploadedAt: now, deleteAfter, deletedAt: null },
      ]);
      await auditService.record({
        actor: { type: AuditActorType.Member, id: memberId, role: MEMBER_ROLE },
        action: AuditAction.CheckImageUploaded,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.CheckImage, id: image.id },
        sessionId,
        details: { side, receivedBytes: bytes.length, width, height },
      });
      return this.imageDto(image);
    } catch (error) {
      await checkImageStore.remove(fileId).catch(() => undefined);
      throw error;
    }
  }

  // Submit moves no money and places no hold: the deposit waits for a
  // reviewer (D63). The day's limit counts it now, inside the transaction.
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
      const [account] = await transferRules.ownAccounts(memberId, [body.accountId], session, ["accountId"]);
      transferRules.checkOpen(account, "accountId");
      const { perCheckCents, perDayCents } = config.checkDeposits;
      if (body.amountCents > perCheckCents) {
        throw new TransferRefused(TransferRefusal.OverTransferLimit, 422, `A check can be up to ${formatCents(perCheckCents)}. Nothing was deposited.`, { field: "amountCents", limitCents: perCheckCents });
      }
      const front = await this.freshImage(memberId, body.frontImageId, CheckImageSide.Front, "frontImageId", now, session);
      const back = await this.freshImage(memberId, body.backImageId, CheckImageSide.Back, "backImageId", now, session);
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
      const [deposit] = await CheckDeposit.create(
        [
          {
            publicId: this.newId(),
            memberId,
            accountId: account._id,
            amountCents: body.amountCents,
            frontImageId: front._id,
            backImageId: back._id,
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
      );
      for (const image of [front, back]) {
        const { modifiedCount } = await CheckImage.updateOne({ _id: image._id, depositId: null, deletedAt: null }, { $set: { depositId: deposit._id, deleteAfter: KEPT } }, { session });
        if (modifiedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The image was taken at the same moment");
      }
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

  public async details(memberId: string, publicId: string): Promise<ICheckDepositDto | null> {
    const deposit = await CheckDeposit.findOne({ memberId, publicId });
    return deposit ? this.toDto(deposit) : null;
  }

  // The member's own deposit only; another member's is not found (§9).
  public async memberImage(memberId: string, publicId: string, side: CheckImageSide): Promise<Buffer | null> {
    const deposit = await CheckDeposit.findOne({ memberId, publicId }).lean();
    return deposit ? this.imageOf(deposit, side) : null;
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

  // Staff reads of a member's deposits are recorded (D79): the queue, one
  // deposit and each image shown. Not inside a transaction: nothing changes.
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

  public async staffImage(publicId: string, side: CheckImageSide): Promise<Buffer | null> {
    const deposit = await CheckDeposit.findOne({ publicId }).lean();
    return deposit ? this.imageOf(deposit, side) : null;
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
  // reviewer, the amount read equal to the member's, the account open, the
  // member active and the per-check limit. Dated the day it really posts.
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
      if (body.amountCents !== deposit.amountCents) throw this.refusal(CheckDecisionRefusal.AmountMismatch, { field: "amountCents" });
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
      const imagesDeleteAfter = this.imagesDeleteAfter(now);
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
          imagesDeleteAfter,
        },
        { status: CheckDepositStatus.Approved, at: now, by },
        session,
      );
      await CheckImage.updateMany({ _id: mongoose.trusted({ $in: [deposit.frontImageId, deposit.backImageId] }), deletedAt: null }, { $set: { deleteAfter: imagesDeleteAfter } }, { session });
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

  // No money and no hold; the day's limit gets the amount back. The
  // member sees the reason, never the note (D66).
  public async reject(staff: StaffSession, publicId: string, body: IRejectCheckBody): Promise<{ details: IStaffCheckDetailsDto; notificationId: string }> {
    return ledgerService.transaction(async (session) => {
      const deposit = await this.found(publicId, session);
      const now = clock.now();
      this.checkDecidable(deposit, staff, now);
      const imagesDeleteAfter = this.imagesDeleteAfter(now);
      const by = { type: AuditActorType.Staff, id: staff.staffId };
      await this.change(
        deposit,
        { status: CheckDepositStatus.Rejected, claim: null, rejectReason: body.reason, staffNote: body.note?.trim() || null, decidedBy: new Types.ObjectId(staff.staffId), decidedByName: staff.name, decidedAt: now, imagesDeleteAfter },
        { status: CheckDepositStatus.Rejected, at: now, by },
        session,
      );
      await CheckImage.updateMany({ _id: mongoose.trusted({ $in: [deposit.frontImageId, deposit.backImageId] }), deletedAt: null }, { $set: { deleteAfter: imagesDeleteAfter } }, { session });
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

  // ----- Jobs (D64, D65, D63) -----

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

  // Images past their date (24 hours unsubmitted, 30 days after a
  // decision), and any stored file whose record was never written.
  public async dueImages(now: Date): Promise<string[]> {
    const records = await CheckImage.find({ deletedAt: null, deleteAfter: mongoose.trusted({ $lte: now }) }, { _id: 1 }).sort({ _id: 1 }).lean();
    const orphans = await checkImageStore.orphans(now);
    return [...records.map(({ _id }) => String(_id)), ...orphans.map((fileId) => `file:${fileId}`)];
  }

  public async deleteImage(id: string): Promise<boolean> {
    const now = clock.now();
    if (id.startsWith("file:")) {
      const fileId = new Types.ObjectId(id.slice(5));
      if (await CheckImage.exists({ fileId })) return false;
      await checkImageStore.remove(fileId);
      return true;
    }
    const image = await CheckImage.findOne({ _id: id, deletedAt: null }).lean();
    if (!image || image.deleteAfter > now) return false;
    // The file first: if the record were marked first, a stop between the
    // two would keep a file nobody deletes any more.
    if (image.fileId) await checkImageStore.remove(image.fileId);
    return ledgerService.transaction(async (session) => {
      const { modifiedCount } = await CheckImage.updateOne({ _id: id, deletedAt: null }, { $set: { deletedAt: now } }, { session });
      if (modifiedCount !== 1) return false;
      let deposit: CheckDepositDocument | null = null;
      if (image.depositId) {
        deposit = await CheckDeposit.findById(image.depositId, null, { session });
        const left = await CheckImage.countDocuments({ depositId: image.depositId, deletedAt: null }, { session });
        if (deposit && !left) await CheckDeposit.updateOne({ _id: deposit._id, imagesDeletedAt: null }, { $set: { imagesDeletedAt: now } }, { session });
      }
      await auditService.record(
        {
          actor: { type: AuditActorType.Job, id: JobName.CheckImages },
          action: AuditAction.CheckImagesDeleted,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.CheckImage, id },
          details: { side: image.side, depositId: image.depositId ? String(image.depositId) : null, submitted: Boolean(image.depositId) },
        },
        session,
      );
      return true;
    });
  }

  // ----- Helpers -----

  private async freshImage(memberId: string, publicId: string, side: CheckImageSide, field: string, now: Date, session: ClientSession): Promise<CheckImageDocument> {
    const image = await CheckImage.findOne({ memberId, publicId, side }, null, { session });
    const name = side === CheckImageSide.Front ? "front" : "back";
    if (!image || image.deletedAt || !image.fileId || image.deleteAfter <= now) {
      throw new TransferRefused(TransferRefusal.ImageMissing, 422, `Add the photo of the ${name} of the check again. Nothing was deposited.`, { field });
    }
    if (image.depositId) throw new TransferRefused(TransferRefusal.ImageUsed, 422, `That photo of the ${name} is already in a deposit. Take a new one. Nothing was deposited.`, { field });
    return image;
  }

  private async imageOf(deposit: { frontImageId: Types.ObjectId; backImageId: Types.ObjectId }, side: CheckImageSide): Promise<Buffer | null> {
    const image = await CheckImage.findById(side === CheckImageSide.Front ? deposit.frontImageId : deposit.backImageId).lean();
    if (!image || image.deletedAt || !image.fileId) return null;
    return checkImageStore.read(image.fileId);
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

  private imagesDeleteAfter(now: Date) {
    return new Date(now.getTime() + config.checkDeposits.decidedImageDays * DAY_MS);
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
      imagesDeleted: Boolean(deposit.imagesDeletedAt),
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
      hasDuplicate: (await this.duplicatesOf(deposit, session)).length > 0,
    };
  }

  private async staffDto(deposit: CheckDepositDocument, staff: StaffSession, session?: ClientSession): Promise<IStaffCheckDetailsDto> {
    const row = await this.row(deposit, staff, session);
    const account = (await accountService.findById(deposit.accountId, session))!;
    const images = await CheckImage.find({ _id: mongoose.trusted({ $in: [deposit.frontImageId, deposit.backImageId] }) }, null, { session });
    const live = (side: CheckImageSide) => {
      const image = images.find((each) => each.side === side && !each.deletedAt);
      return image ? this.imageDto(image) : null;
    };
    const recent = await CheckDeposit.find({ memberId: deposit.memberId, _id: mongoose.trusted({ $ne: deposit._id }) }, null, { session })
      .sort({ submittedAt: -1 })
      .limit(config.checkDeposits.recentShown)
      .lean();
    return {
      ...row,
      account: { type: account.type, maskedNumber: accountService.maskedNumber(account), status: account.status },
      images: { front: live(CheckImageSide.Front), back: live(CheckImageSide.Back) },
      imagesDeleted: Boolean(deposit.imagesDeletedAt),
      recent: recent.map((each) => ({ id: each.publicId, amountCents: each.amountCents, status: each.status, submittedAt: each.submittedAt.toISOString(), rejectReason: each.rejectReason })),
      duplicates: await this.duplicatesOf(deposit, session),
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

  // The same file in another deposit, any member's: a warning with a link,
  // never a refusal (D63).
  private async duplicatesOf(deposit: CheckDepositDocument, session?: ClientSession) {
    const own = await CheckImage.find({ _id: mongoose.trusted({ $in: [deposit.frontImageId, deposit.backImageId] }) }, { sha256: 1 }, { session }).lean();
    const same = await CheckImage.find({ sha256: mongoose.trusted({ $in: own.map(({ sha256 }) => sha256) }), depositId: mongoose.trusted({ $nin: [null, deposit._id] }) }, null, { session }).lean();
    const deposits = await CheckDeposit.find({ _id: mongoose.trusted({ $in: same.map(({ depositId }) => depositId) }) }, { publicId: 1, memberId: 1 }, { session }).lean();
    return same.flatMap((image) => {
      const other = deposits.find(({ _id }) => String(_id) === String(image.depositId));
      return other ? [{ id: other.publicId, side: image.side, sameMember: String(other.memberId) === String(deposit.memberId) }] : [];
    });
  }

  private imageDto(image: CheckImageDocument): ICheckImageDto {
    return { id: image.publicId, side: image.side, width: image.width, height: image.height };
  }

  private refusal(reason: CheckDecisionRefusal, details: Record<string, unknown> = {}) {
    const answers: Record<CheckDecisionRefusal, [number, string]> = {
      [CheckDecisionRefusal.NotFound]: [404, "We couldn't find that."],
      [CheckDecisionRefusal.ClaimedByOther]: [409, `${details.claimedBy ?? "Another reviewer"} is reviewing this deposit. You can look, not decide.`],
      [CheckDecisionRefusal.NotClaimed]: [409, "Open the deposit again to review it: your 30 minutes ran out."],
      [CheckDecisionRefusal.AlreadyDecided]: [409, "This deposit was already decided."],
      [CheckDecisionRefusal.AmountMismatch]: [422, "The amount you read doesn't match the member's amount. Check it again, or reject the deposit with “Amount doesn't match”."],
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
