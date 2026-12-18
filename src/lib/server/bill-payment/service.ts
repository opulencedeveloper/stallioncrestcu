import { ClientSession, Types } from "mongoose";
import { formatCents } from "../../../utils/money";
import { AccountType } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { clock } from "../clock/service";
import config from "../config";
import { IBillPayment } from "../external-transfer/interface";
import { externalTransferRules } from "../external-transfer/rules";
import { externalTransferService } from "../external-transfer/service";
import { HoldReason } from "../hold/enum";
import { holdService } from "../hold/service";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { onDuplicateRetry } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import { payeeService } from "../payee/service";
import { Transfer } from "../transfer/entity";
import { TransferKind, TransferRefusal, TransferStatus } from "../transfer/enum";
import { TransferRefused } from "../transfer/error";
import { ITransfer, ITransferContext } from "../transfer/interface";
import { transferRules } from "../transfer/rules";
import { calendarDate } from "../utils/calendar-date";
import { IBillPaymentBody } from "./interface";

// How the answer to a key is built, now or from the payment later.
type Answer = (transfer: ITransfer, own: AccountDocument[]) => IStoredAnswer;

// Payments to a payee at an invented biller (D53, E11). From checking
// only; after that, the steps and jobs of money sent to another bank. No
// money leaves the credit union: the billers exist only in
// payee/constant.ts.
class BillPaymentService {
  public async submit(body: IBillPaymentBody, context: ITransferContext, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction((session) => this.submitIn(body, context, answer, session));
  }

  // Inside a transaction: also a schedule's date (D54). Everything is
  // checked again here: the review screen decides nothing.
  public async submitIn(body: IBillPaymentBody, context: ITransferContext, answer: Answer, session: ClientSession): Promise<IStoredAnswer> {
    const { memberId, key } = context;
    const { amountCents } = body;
    const requestHash = idempotencyService.requestHash(TransferKind.BillPay, body);
    const earlier = await transferRules.earlierAnswer(context, requestHash, answer, session);
    if (earlier) return earlier;
    // After the first read, so no later date can be in this snapshot.
    const now = clock.now();
    await transferRules.activeMember(memberId, session);
    const [account] = await transferRules.ownAccounts(memberId, [body.accountId], session);
    // Written to, so removing the payee at the same moment starts over.
    const payee = await payeeService.use(memberId, body.payeeId, session);
    if (!payee) throw new TransferRefused(TransferRefusal.AccountNotFound, 404, "We couldn't find that.");
    if (account.type !== AccountType.Checking) {
      throw new TransferRefused(TransferRefusal.NotChecking, 422, "Bills can be paid from checking only. Nothing moved.", { field: "accountId" });
    }
    transferRules.checkOpen(account, "accountId");
    const today = calendarDate.of(now);
    await this.checkLimits(memberId, amountCents, today, session);
    const availableCents = transferRules.available(account);
    if (amountCents > availableCents) throw transferRules.notEnough(availableCents);

    const transferId = new Types.ObjectId();
    const by = transferRules.initiator(context);
    // A payment has no hold at the other end: only the dates out.
    const { businessDate, settlesOn, returnsOn } = externalTransferRules.datesFor(now);
    const hold = await holdService.place(
      { accountId: account.id, amountCents, reason: HoldReason.BillpayPending, placedBy: by, relatedId: transferId.toString(), releaseOn: businessDate },
      session,
    );
    await transferRules.countOn(today, memberId, TransferKind.BillPay, amountCents, session);
    const [payment] = await onDuplicateRetry("This key was used a moment ago", () =>
      Transfer.create(
        [
          {
            _id: transferId,
            reference: ledgerService.newReference(),
            kind: TransferKind.BillPay,
            status: TransferStatus.Pending,
            memberId,
            fromAccountId: account._id,
            payeeId: payee.id,
            billerName: payee.biller.name,
            payeeAccount: { category: payee.biller.category, maskedNumber: payee.account.maskedNumber, nickname: payee.nickname },
            otherBankResult: payee.account.result ?? null,
            amountCents,
            overdraftCents: 0,
            effectiveDate: today,
            businessDate,
            settlesOn,
            returnsOn,
            holdId: hold._id,
            journalIds: [],
            history: [{ status: TransferStatus.Pending, at: now, by: { type: by.type, id: by.id ?? null } }],
            completedAt: null,
            idempotencyKey: key,
            requestHash,
            ...transferRules.scheduledFields(context),
            createdAt: now,
          },
        ],
        { session },
      ),
    );
    return externalTransferService.submitted(payment.toObject() as unknown as IBillPayment, context, requestHash, answer, session);
  }

  private async checkLimits(memberId: string, amountCents: number, today: string, session: ClientSession) {
    const { perTransferCents, perDayCents } = config.transfers.billPay;
    const leftTodayCents = this.leftCents((await transferRules.usageOn(today, memberId, TransferKind.BillPay, session))?.sentCents);
    const refuse = (reason: TransferRefusal, limitCents: number, message: string) =>
      new TransferRefused(reason, 422, `${message} You have ${formatCents(leftTodayCents)} left today.`, { field: "amountCents", limitCents, leftTodayCents });
    if (amountCents > perTransferCents) throw refuse(TransferRefusal.OverTransferLimit, perTransferCents, `You can pay up to ${formatCents(perTransferCents)} at a time.`);
    if (amountCents > leftTodayCents) throw refuse(TransferRefusal.OverDailyLimit, perDayCents, `You can pay up to ${formatCents(perDayCents)} in bills a day.`);
  }

  private leftCents(sentCents = 0) {
    return Math.max(0, config.transfers.billPay.perDayCents - sentCents);
  }
}

export const billPaymentService = new BillPaymentService();
