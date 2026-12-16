import mongoose, { Types } from "mongoose";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { clock } from "../clock/service";
import config from "../config";
import { externalTransferRules } from "../external-transfer/rules";
import { IExternalTransfer } from "../external-transfer/interface";
import { businessCalendar } from "../utils/business-calendar";
import { calendarDate } from "../utils/calendar-date";
import { Transfer } from "./entity";
import { TransferKind, TransferStatus } from "./enum";
import { IExternalDetailsDto, ITransfer, ITransferPageDto, ITransferQuery, ITransferRecordDto } from "./interface";
import { transferRules } from "./rules";

// What a member sent, read back: the list, one transfer, and what is still
// on its way on one account. Only ever the member's own (SEC-009).
class TransferRecords {
  // Newest first. The cursor is the last reference of the page before.
  public async list(memberId: string, { kind, status, cursor }: ITransferQuery): Promise<ITransferPageDto> {
    const limit = config.transfers.pageSize;
    const last = cursor ? await Transfer.findOne({ memberId, reference: cursor }, { _id: 1 }).lean() : null;
    // A reference that isn't the member's: nothing comes after it.
    if (cursor && !last) return { transfers: [], nextCursor: null };
    const found = await Transfer.find({ memberId, ...(kind && { kind }), ...(status && { status }), ...(last && { _id: mongoose.trusted({ $lt: last._id }) }) })
      .sort({ _id: -1 })
      .limit(limit + 1)
      .lean();
    const own = await accountService.listForMember(memberId);
    const page = found.slice(0, limit);
    return {
      transfers: page.map((transfer) => this.toRecord(transfer, own)),
      nextCursor: found.length > limit ? page[page.length - 1].reference : null,
    };
  }

  public async find(memberId: string, reference: string): Promise<ITransferRecordDto | null> {
    const transfer = await Transfer.findOne({ memberId, reference }).lean();
    return transfer && this.toRecord(transfer, await accountService.listForMember(memberId));
  }

  // Why this account's current and available balances differ, and what is
  // about to come or go: everything pending, and incoming money on hold.
  public async unfinishedOn(account: AccountDocument): Promise<ITransferRecordDto[]> {
    const memberId = String(account.memberId);
    const side = [{ fromAccountId: account._id }, { toAccountId: account._id }];
    const found = await Transfer.find({ memberId, linkedAccountId: mongoose.trusted({ $exists: true }), completedAt: null, $or: side }).sort({ _id: -1 }).lean();
    const own = await accountService.listForMember(memberId);
    return found
      .filter(({ status, kind }) => status === TransferStatus.Pending || kind === TransferKind.ExternalIn)
      .map((transfer) => this.toRecord(transfer, own));
  }

  // For the member who sent it. How the other bank will answer is never in
  // here, only how it did.
  public toRecord(transfer: ITransfer & { _id: Types.ObjectId }, own: AccountDocument[]): ITransferRecordDto {
    return {
      reference: transfer.reference,
      kind: transfer.kind,
      status: transfer.status,
      amountCents: transfer.amountCents,
      overdraftCents: transfer.overdraftCents,
      effectiveDate: transfer.effectiveDate,
      from: transferRules.accountDto(transfer.fromAccountId, own),
      to: transfer.kind === TransferKind.P2p ? null : transferRules.accountDto(transfer.toAccountId, own),
      recipientName: transfer.recipientName ?? null,
      note: transfer.note ?? null,
      external: externalTransferRules.isExternal(transfer) ? this.externalOf(transfer) : null,
    };
  }

  private externalOf(transfer: IExternalTransfer): IExternalDetailsDto {
    const { kind, status, amountCents, businessDate, settlesOn, returnsOn, availableOn, history, completedAt, createdAt } = transfer;
    const isHeld = kind === TransferKind.ExternalOut ? status === TransferStatus.Pending : !completedAt && status !== TransferStatus.Pending;
    return {
      bankName: transfer.bankName,
      accountName: transfer.otherAccount.name,
      maskedNumber: transfer.otherAccount.maskedNumber,
      businessDate,
      settlesOn,
      returnsOn,
      availableOn: availableOn ?? null,
      delay: externalTransferRules.delayOf(createdAt, businessDate),
      cutoffAt: businessCalendar.cutoff(businessDate).toISOString(),
      canCancel: externalTransferRules.canCancel(transfer, clock.now()),
      onHoldCents: isHeld ? amountCents : 0,
      returnCode: transfer.returnCode ?? null,
      failure: transfer.failure ?? null,
      steps: history.map(({ status: reached, at }) => ({ status: reached, date: calendarDate.of(at) })),
      finishedOn: completedAt ? calendarDate.of(completedAt) : null,
    };
  }
}

export const transferRecords = new TransferRecords();
