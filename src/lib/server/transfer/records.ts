import mongoose, { Types } from "mongoose";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { clock } from "../clock/service";
import config from "../config";
import { externalTransferRules } from "../external-transfer/rules";
import { ISteppedTransfer } from "../external-transfer/interface";
import { businessCalendar } from "../utils/business-calendar";
import { calendarDate } from "../utils/calendar-date";
import { FOREIGN_COUNTRIES } from "../international/constant";
import { Schedule } from "../schedule/entity";
import { Transfer } from "./entity";
import { TransferKind, TransferStatus } from "./enum";
import { IExternalDetailsDto, IForeignDetails, IForeignDetailsDto, ITransfer, ITransferPageDto, ITransferQuery, ITransferRecordDto } from "./interface";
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
    const schedules = await this.schedulesOf(page);
    return {
      transfers: page.map((transfer) => this.toRecord(transfer, own, schedules)),
      nextCursor: found.length > limit ? page[page.length - 1].reference : null,
    };
  }

  public async find(memberId: string, reference: string): Promise<ITransferRecordDto | null> {
    const transfer = await Transfer.findOne({ memberId, reference }).lean();
    return transfer && this.toRecord(transfer, await accountService.listForMember(memberId), await this.schedulesOf([transfer]));
  }

  // Why this account's current and available balances differ, and what is
  // about to come or go: everything pending, and incoming money on hold.
  public async unfinishedOn(account: AccountDocument): Promise<ITransferRecordDto[]> {
    const memberId = String(account.memberId);
    const side = [{ fromAccountId: account._id }, { toAccountId: account._id }];
    const found = await Transfer.find({ memberId, businessDate: mongoose.trusted({ $exists: true }), completedAt: null, $or: side }).sort({ _id: -1 }).lean();
    const own = await accountService.listForMember(memberId);
    return found
      .filter(({ status, kind }) => status === TransferStatus.Pending || kind === TransferKind.ExternalIn)
      .map((transfer) => this.toRecord(transfer, own));
  }

  // For the member who sent it. How the other bank will answer is never in
  // here, only how it did.
  public toRecord(transfer: ITransfer & { _id: Types.ObjectId }, own: AccountDocument[], schedules = new Map<string, string>()): ITransferRecordDto {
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
      external: externalTransferRules.isStepped(transfer) ? this.externalOf(transfer) : null,
      payee: externalTransferRules.isBillPay(transfer) ? { billerName: transfer.billerName, ...transfer.payeeAccount } : null,
      // Made by a schedule (D54): its public id, and the date it was for.
      schedule: transfer.scheduleId ? { id: schedules.get(String(transfer.scheduleId)) ?? null, date: transfer.scheduledFor! } : null,
      foreign: transfer.foreign ? this.foreignOf(transfer.foreign) : null,
    };
  }

  // Abroad (owner, 2026-12-25): as it was when it was sent.
  private foreignOf({ country, currency, swift, rateMicros, recipientAmountMinor }: IForeignDetails): IForeignDetailsDto {
    const name = FOREIGN_COUNTRIES.find(({ code }) => code === country)?.name ?? country;
    return { country, countryName: name, currency, swift, rate: (rateMicros / 1_000_000).toFixed(6), recipientAmountMinor };
  }

  // The public ids of the schedules that made these transfers.
  private async schedulesOf(transfers: Pick<ITransfer, "scheduleId">[]) {
    const ids = transfers.flatMap(({ scheduleId }) => (scheduleId ? [scheduleId] : []));
    if (!ids.length) return new Map<string, string>();
    const found = await Schedule.find({ _id: mongoose.trusted({ $in: ids }) }, { publicId: 1 }).lean();
    return new Map(found.map(({ _id, publicId }) => [String(_id), publicId]));
  }

  // The steps, for a bill payment too (D53). Its other side is the biller
  // and the payee's nickname; `payee` has the rest.
  private externalOf(transfer: ISteppedTransfer): IExternalDetailsDto {
    const { status, amountCents, businessDate, settlesOn, returnsOn, availableOn, history, completedAt, createdAt } = transfer;
    const isHeld = externalTransferRules.isOutgoing(transfer) ? status === TransferStatus.Pending : !completedAt && status !== TransferStatus.Pending;
    const isPayment = externalTransferRules.isBillPay(transfer);
    return {
      bankName: isPayment ? transfer.billerName : transfer.bankName,
      accountName: isPayment ? (transfer.payeeAccount.nickname ?? "") : transfer.otherAccount.name,
      maskedNumber: isPayment ? transfer.payeeAccount.maskedNumber : transfer.otherAccount.maskedNumber,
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
