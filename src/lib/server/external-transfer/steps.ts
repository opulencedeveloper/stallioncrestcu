import mongoose, { ClientSession } from "mongoose";
import { GlCode } from "../account/enum";
import { accountService } from "../account/service";
import { AuditActorType } from "../audit/enum";
import { clock } from "../clock/service";
import { HoldReason } from "../hold/enum";
import { holdService } from "../hold/service";
import { JobName } from "../job/enum";
import { EntrySide, JournalType } from "../ledger/enum";
import { IInitiator, IPostEntry } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import { linkedAccountService } from "../linked-account/service";
import { NotificationKind } from "../notification/enum";
import { notificationService } from "../notification/service";
import { Transfer } from "../transfer/entity";
import { TransferKind, TransferStatus } from "../transfer/enum";
import { businessCalendar } from "../utils/business-calendar";
import { calendarDate } from "../utils/calendar-date";
import { TransferFailure } from "./enum";
import { IExternalTransfer } from "./interface";
import { externalTransferRules } from "./rules";
import { externalTransferService } from "./service";

const MEMO = "Transfer with another bank";

// What a step works with. `now` is one time for all of it.
interface Step {
  transfer: IExternalTransfer;
  now: Date;
  by: IInitiator;
  session: ClientSession;
}

// The steps of transfers with other banks that the jobs take (D49, D50,
// E4 and E4b). Each transfer in its own transaction, and only from the
// state the step expects: that alone makes a job safe to run twice, two at
// once, or again after a crash.
class ExternalTransferSteps {
  // What a job has to look at now, oldest first.
  public async due(job: JobName, now: Date): Promise<string[]> {
    const found = await Transfer.find(this.dueFilter(job, calendarDate.of(now)), { _id: 1, status: 1, businessDate: 1 })
      .sort({ _id: 1 })
      .lean();
    return found.filter(({ businessDate }) => job !== JobName.AchCutoff || now >= businessCalendar.cutoff(businessDate!)).map(({ _id }) => String(_id));
  }

  // False when the transfer isn't waiting for this step any more.
  public async run(job: JobName, id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const transfer = await Transfer.findOne({ _id: id, ...this.dueFilter(job, null) }, null, { session }).lean();
      // After the first read, so no later date can be in this snapshot.
      const now = clock.now();
      if (!transfer || !externalTransferRules.isExternal(transfer) || !this.isTime(job, transfer, now)) return false;
      const step = { transfer, now, by: { type: AuditActorType.Job, id: job }, session };
      if (job === JobName.AchCutoff) await this.cutoff(step);
      else if (job === JobName.AchSettlement) await this.settle(step);
      else if (job === JobName.AchReturns) await this.returnOrFinish(step);
      else await this.releaseHold(step);
      return true;
    });
  }

  // `today` null: whatever the date.
  private dueFilter(job: JobName, today: string | null) {
    const on = (field: string) => (today ? { [field]: mongoose.trusted({ $lte: today }) } : {});
    const waiting = { linkedAccountId: mongoose.trusted({ $exists: true }), completedAt: null };
    if (job === JobName.AchCutoff) return { ...waiting, status: TransferStatus.Pending, ...on("businessDate") };
    if (job === JobName.AchSettlement) return { ...waiting, status: TransferStatus.Processing, ...on("settlesOn") };
    // Incoming money that isn't returned waits for the end of its hold. One
    // that still has a return to come keeps its hold, however late that is.
    if (job === JobName.AchReturns) return { ...waiting, status: TransferStatus.Posted, ...on("returnsOn"), $or: [{ kind: TransferKind.ExternalOut }, { otherBankResult: mongoose.trusted({ $ne: null }) }] };
    return { ...waiting, status: TransferStatus.Posted, ...on("availableOn"), kind: TransferKind.ExternalIn, otherBankResult: null };
  }

  private isTime(job: JobName, transfer: IExternalTransfer, now: Date) {
    const today = calendarDate.of(now);
    if (job === JobName.AchCutoff) return now >= businessCalendar.cutoff(transfer.businessDate);
    if (job === JobName.AchSettlement) return today >= transfer.settlesOn;
    return today >= (job === JobName.AchReturns ? transfer.returnsOn : transfer.availableOn!);
  }

  // Out: the hold becomes the posting. In: the money is added and held.
  private async cutoff(step: Step) {
    const { transfer, now, by, session } = step;
    const { amountCents, availableOn } = transfer;
    const isOut = transfer.kind === TransferKind.ExternalOut;
    const accountId = this.accountOf(transfer);
    const failure = await this.problem(transfer, session);
    if (failure) {
      if (transfer.holdId) externalTransferService.expectEnded(await holdService.release(String(transfer.holdId), by, session, String(transfer._id)));
      const failed = await externalTransferService.move(transfer, TransferStatus.Failed, { failure, completedAt: now, emailDue: true }, by, now, session);
      return this.alert(failed, NotificationKind.TransferFailed, session);
    }
    if (isOut) {
      externalTransferService.expectEnded(await holdService.consume(String(transfer.holdId), by, session, String(transfer._id)));
      const journalId = await this.post(step, JournalType.AchOut, `To ${externalTransferRules.otherName(transfer)}`, accountId, GlCode.AchClearing, transfer.reference);
      await externalTransferService.move(transfer, TransferStatus.Processing, { journalIds: [journalId] }, by, now, session);
      return;
    }
    const journalId = await this.post(step, JournalType.AchIn, `From ${externalTransferRules.otherName(transfer)}`, GlCode.AchClearing, accountId, transfer.reference);
    const hold = await holdService.place({ accountId, amountCents, reason: HoldReason.AchPending, placedBy: by, relatedId: String(transfer._id), releaseOn: availableOn }, session);
    await externalTransferService.move(transfer, TransferStatus.Processing, { journalIds: [journalId], holdId: hold._id }, by, now, session);
  }

  private async settle(step: Step) {
    const { transfer, now, by, session } = step;
    const [debit, credit] = transfer.kind === TransferKind.ExternalOut ? [GlCode.AchClearing, GlCode.ExternalSettlement] : [GlCode.ExternalSettlement, GlCode.AchClearing];
    const journalId = await this.post(step, JournalType.AchSettlement, undefined, debit, credit);
    await externalTransferService.move(transfer, TransferStatus.Posted, { journalIds: [...transfer.journalIds, journalId] }, by, now, session);
  }

  // The day on which the other bank's answer can come. Without one, money
  // sent out has arrived for good.
  private async returnOrFinish(step: Step) {
    const { transfer, now, by, session } = step;
    const { otherBankResult: returnCode } = transfer;
    if (!returnCode) {
      await this.finish(step);
      return;
    }
    const accountId = this.accountOf(transfer);
    const isOut = transfer.kind === TransferKind.ExternalOut;
    // The money to take back is the money on hold: the account can't go
    // below zero, whatever happened to the rest.
    if (!isOut) externalTransferService.expectEnded(await holdService.consume(String(transfer.holdId), by, session, String(transfer._id)));
    const [debit, credit] = isOut ? [GlCode.ExternalSettlement, accountId] : [accountId, GlCode.ExternalSettlement];
    const text = `Returned: ${isOut ? "to" : "from"} ${externalTransferRules.otherName(transfer)}`;
    const journalId = await this.post(step, JournalType.AchReturn, text, debit, credit);
    const values = { returnCode, journalIds: [...transfer.journalIds, journalId], completedAt: now, emailDue: true };
    const returned = await externalTransferService.move(transfer, TransferStatus.Returned, values, by, now, session);
    await this.alert(returned, NotificationKind.TransferReturned, session);
  }

  private async releaseHold(step: Step) {
    const { transfer, by, session } = step;
    externalTransferService.expectEnded(await holdService.release(String(transfer.holdId), by, session, String(transfer._id)));
    await this.finish(step);
  }

  // No new state: the last step is over.
  private async finish({ transfer, now, session }: Step) {
    const { modifiedCount } = await Transfer.updateOne({ _id: transfer._id, status: TransferStatus.Posted, completedAt: null }, { $set: { completedAt: now } }, { session });
    if (modifiedCount !== 1) throw new Error("The transfer changed inside its own transaction");
  }

  // Both accounts once more, as they are at the cut-off.
  private async problem(transfer: IExternalTransfer, session: ClientSession): Promise<TransferFailure | null> {
    if (!(await accountService.isOpen(this.accountOf(transfer), session))) return TransferFailure.AccountNotOpen;
    return (await linkedAccountService.exists(String(transfer.linkedAccountId), session)) ? null : TransferFailure.LinkedAccountGone;
  }

  // One journal between two accounts, each given by its id or its code.
  private async post({ transfer, now, by, session }: Step, type: JournalType, text: string | undefined, debit: string, credit: string, reference?: string) {
    const { amountCents } = transfer;
    const entry = async (account: string, side: EntrySide): Promise<IPostEntry> => {
      const isInternal = Object.values<string>(GlCode).includes(account);
      return isInternal ? { accountId: await accountService.internalId(account as GlCode, session), side, amountCents } : { accountId: account, side, amountCents, description: text };
    };
    const { journal, replayed } = await ledgerService.post(
      {
        type,
        memo: MEMO,
        initiator: by,
        idempotencyKey: `${type}:${transfer._id}`,
        effectiveDate: calendarDate.of(now),
        relatedId: String(transfer._id),
        reference,
        entries: [await entry(debit, EntrySide.Debit), await entry(credit, EntrySide.Credit)],
      },
      session,
    );
    // Can't happen: the journal and the new state commit together.
    if (replayed) throw new Error("This step was posted before without changing the transfer");
    return journal._id;
  }

  private async alert(transfer: IExternalTransfer, kind: NotificationKind.TransferReturned | NotificationKind.TransferFailed, session: ClientSession) {
    const name = await externalTransferService.accountName(transfer, session);
    await notificationService.alertAboutTransfer(String(transfer.memberId), kind, externalTransferRules.bad(transfer, name), session);
  }

  private accountOf({ fromAccountId, toAccountId }: IExternalTransfer) {
    return String(fromAccountId ?? toAccountId);
  }
}

export const externalTransferSteps = new ExternalTransferSteps();
