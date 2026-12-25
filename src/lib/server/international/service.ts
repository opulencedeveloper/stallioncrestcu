import { ClientSession, Types } from "mongoose";
import { maskIban, recipientAmountMinor } from "../../../utils/international";
import { AccountDocument } from "../account/interface";
import { clock } from "../clock/service";
import config from "../config";
import { externalTransferRules } from "../external-transfer/rules";
import { externalTransferService } from "../external-transfer/service";
import { HoldReason } from "../hold/enum";
import { holdService } from "../hold/service";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { onDuplicateRetry } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import { Transfer } from "../transfer/entity";
import { TransferKind, TransferRefusal, TransferStatus } from "../transfer/enum";
import { TransferRefused } from "../transfer/error";
import { ITransfer, ITransferContext } from "../transfer/interface";
import { transferRules } from "../transfer/rules";
import { calendarDate } from "../utils/calendar-date";
import { FOREIGN_ANSWERS, FOREIGN_COUNTRIES } from "./constant";
import { IInternationalOptionsDto, IInternationalTransfer, IInternationalTransferBody } from "./interface";

// How the answer to a key is built, now or from the transfer later.
type Answer = (transfer: ITransfer, own: AccountDocument[]) => IStoredAnswer;

// Transfers abroad (owner, 2026-12-25): from checking or savings, to a bank
// and a recipient the member types, at a fixed rate. After that, the steps
// and jobs of money sent to another bank. No money leaves the app.
class InternationalTransferService {
  public async submit(body: IInternationalTransferBody, context: ITransferContext, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction((session) => this.submitIn(body, context, answer, session));
  }

  // Everything is checked again here: the review screen decides nothing.
  private async submitIn(body: IInternationalTransferBody, context: ITransferContext, answer: Answer, session: ClientSession): Promise<IStoredAnswer> {
    const { memberId, key } = context;
    const { amountCents } = body;
    const requestHash = idempotencyService.requestHash(TransferKind.International, body);
    const earlier = await transferRules.earlierAnswer(context, requestHash, answer, session);
    if (earlier) return earlier;
    // After the first read, so no later date can be in this snapshot.
    const now = clock.now();
    await transferRules.activeMember(memberId, session);
    const [account] = await transferRules.ownAccounts(memberId, [body.accountId], session, ["accountId"]);
    transferRules.checkOpen(account, "accountId");
    // The validator only takes these countries.
    const country = FOREIGN_COUNTRIES.find(({ code }) => code === body.country)!;
    const today = calendarDate.of(now);
    await this.checkLimits(memberId, amountCents, today, session);
    const availableCents = transferRules.available(account);
    if (amountCents > availableCents) throw transferRules.notEnough(availableCents);

    const transferId = new Types.ObjectId();
    const by = transferRules.initiator(context);
    // Money out: the dates of a transfer to another bank, without a hold at
    // the other end.
    const { businessDate, settlesOn, returnsOn } = externalTransferRules.datesFor(now);
    const hold = await holdService.place({ accountId: account.id, amountCents, reason: HoldReason.AchPending, placedBy: by, relatedId: transferId.toString(), releaseOn: businessDate }, session);
    await transferRules.countOn(today, memberId, TransferKind.International, amountCents, session);
    const [transfer] = await onDuplicateRetry("This key was used a moment ago", () =>
      Transfer.create(
        [
          {
            _id: transferId,
            reference: ledgerService.newReference(),
            kind: TransferKind.International,
            status: TransferStatus.Pending,
            memberId,
            fromAccountId: account._id,
            bankName: body.bankName,
            // The IBAN itself is never kept: the last 4 only.
            otherAccount: { name: body.recipientName, maskedNumber: maskIban(body.iban) },
            foreign: { country: country.code, currency: country.currency, swift: body.swift, rateMicros: country.rateMicros, recipientAmountMinor: recipientAmountMinor(amountCents, country.rateMicros) },
            otherBankResult: FOREIGN_ANSWERS[body.iban.slice(-4)] ?? null,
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
            createdAt: now,
          },
        ],
        { session },
      ),
    );
    return externalTransferService.submitted(transfer.toObject() as unknown as IInternationalTransfer, context, requestHash, answer, session);
  }

  // For the form: the countries with their currency and rate, and the
  // limits. The server works it all out again when it is sent.
  public async options(memberId: string): Promise<IInternationalOptionsDto> {
    const { perTransferCents, perDayCents } = config.transfers.international;
    const today = calendarDate.of(clock.now());
    return {
      countries: FOREIGN_COUNTRIES.map(({ code, name, currency, ibanLength, rateMicros }) => ({ code, name, currency, ibanLength, rate: (rateMicros / 1_000_000).toFixed(6) })),
      perTransferCents,
      perDayCents,
      leftTodayCents: this.leftCents((await transferRules.usageOn(today, memberId, TransferKind.International))?.sentCents),
    };
  }

  private async checkLimits(memberId: string, amountCents: number, today: string, session: ClientSession) {
    const { perTransferCents, perDayCents } = config.transfers.international;
    const leftTodayCents = this.leftCents((await transferRules.usageOn(today, memberId, TransferKind.International, session))?.sentCents);
    const refuse = (reason: TransferRefusal, limitCents: number, message: string) =>
      new TransferRefused(reason, 422, message, { field: "amountCents", limitCents, leftTodayCents });
    if (amountCents > perTransferCents) throw refuse(TransferRefusal.OverTransferLimit, perTransferCents, "That amount is too large.");
    if (amountCents > leftTodayCents) throw refuse(TransferRefusal.OverDailyLimit, perDayCents, "That amount is too large.");
  }

  private leftCents(sentCents = 0) {
    return Math.max(0, config.transfers.international.perDayCents - sentCents);
  }
}

export const internationalTransferService = new InternationalTransferService();
