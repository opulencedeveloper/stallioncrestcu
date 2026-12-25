import crypto from "node:crypto";
import mongoose, { ClientSession, Types } from "mongoose";
import Account from "../account/entity";
import { AccountKind, AccountStatus, AccountType, GlCode, NormalSide } from "../account/enum";
import { AuditAction, AuditOutcome, AuditTargetType } from "../audit/enum";
import { AuditChainConflict } from "../audit/error";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import config from "../config";
import { calendarDate } from "../utils/calendar-date";
import { connectDB, withTransaction } from "../utils/db";
import { randomCode } from "../utils/random-code";
import { requestContext } from "../utils/request-context";
import { Journal, LedgerEntry } from "./entity";
import { Currency, EntrySide, JournalType, LedgerErrorCode } from "./enum";
import { LedgerError } from "./error";
import { IPostEntry, IPostRequest, IPostResult, IReverseRequest, JournalDocument } from "./interface";

const DUPLICATE_KEY = 11000;

// The only way money moves (architecture.md §4). Nothing else in the app
// writes a balance.
class LedgerService {
  // Runs fn in one transaction, and again from the start whenever it lost a
  // race, so money, audit and whatever else fn writes commit together or
  // not at all (D33). fn may run more than once: no effects outside the
  // session.
  public async transaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
    await this.ensureInternalAccounts();
    return withTransaction(fn, {
      isRetryable: (error) =>
        error instanceof AuditChainConflict || (error instanceof LedgerError && error.code === LedgerErrorCode.VersionConflict),
      retries: config.ledger.transactionRetries,
      maxDelayMs: config.ledger.transactionMaxDelayMs,
    });
  }

  // Posts one balanced journal. `session` comes from `transaction` above.
  public async post(request: IPostRequest, session: ClientSession): Promise<IPostResult> {
    return this.write(request, session);
  }

  // Undoes a journal with a new one, sides swapped. Once per journal, and
  // never past what a member has available.
  public async reverse(request: IReverseRequest, session: ClientSession): Promise<IPostResult> {
    const original = Types.ObjectId.isValid(request.journalId) ? await Journal.findById(request.journalId, null, { session }) : null;
    if (!original) throw new LedgerError(LedgerErrorCode.JournalNotFound, "There is no such journal");
    const entries = await LedgerEntry.find({ journalId: original._id }, null, { session }).lean();
    const { maxDescriptionLength } = config.ledger;
    return this.write(
      {
        type: JournalType.Reversal,
        memo: request.memo ?? `Reversal of ${original.reference}`,
        initiator: request.initiator,
        idempotencyKey: request.idempotencyKey,
        currency: original.currency,
        ...(request.relatedId && { relatedId: request.relatedId }),
        entries: entries.map((entry) => ({
          accountId: String(entry.accountId),
          side: entry.side === EntrySide.Debit ? EntrySide.Credit : EntrySide.Debit,
          amountCents: entry.amountCents,
          ...(request.describe && { description: `Reversal · ${entry.description ?? original.memo}`.slice(0, maxDescriptionLength) }),
        })),
      },
      session,
      original,
    );
  }

  private async write(request: IPostRequest, session: ClientSession, reverses?: JournalDocument): Promise<IPostResult> {
    if (!session?.inTransaction()) throw new Error("Money moves only inside ledgerService.transaction");
    this.checkShape(request);
    const contentHash = this.contentHash(request, reverses);

    const existing = await Journal.findOne({ idempotencyKey: request.idempotencyKey }, null, { session });
    if (existing) {
      if (existing.contentHash !== contentHash) {
        throw new LedgerError(LedgerErrorCode.IdempotencyMismatch, "This idempotency key was already used for something else");
      }
      return { journal: existing, replayed: true };
    }
    if (reverses && (await Journal.exists({ reversesJournalId: reverses._id }).session(session))) {
      throw new LedgerError(LedgerErrorCode.AlreadyReversed, "This journal was already reversed");
    }

    const postedAt = clock.now();
    const effectiveDate = this.effectiveDate(request.effectiveDate, postedAt);
    const journalId = new Types.ObjectId();
    // Always in the same order, so two journals on the same accounts queue
    // up instead of blocking each other.
    const inOrder = [...request.entries].sort((a, b) => (a.accountId < b.accountId ? -1 : 1));
    const entries = [];
    for (const entry of inOrder) {
      const { version, balanceCents } = await this.moveBalance(entry, effectiveDate, session);
      entries.push({
        journalId,
        accountId: new Types.ObjectId(entry.accountId),
        side: entry.side,
        amountCents: entry.amountCents,
        accountVersion: version,
        balanceAfterCents: balanceCents,
        effectiveDate,
        ...(entry.description && { description: entry.description }),
      });
    }

    try {
      const [journal] = await Journal.create(
        [
          {
            _id: journalId,
            reference: request.reference ?? this.newReference(),
            type: request.type,
            memo: request.memo,
            currency: request.currency ?? Currency.Usd,
            postedAt,
            effectiveDate,
            initiator: { type: request.initiator.type, id: request.initiator.id ?? null },
            idempotencyKey: request.idempotencyKey,
            contentHash,
            entryCount: entries.length,
            ...(reverses && { reversesJournalId: reverses._id }),
            ...(request.relatedId && { relatedId: request.relatedId }),
            requestId: requestContext.get()?.requestId ?? null,
          },
        ],
        { session },
      );
      await LedgerEntry.create(entries, { session, ordered: true });
      await auditService.record(
        {
          actor: request.initiator,
          action: AuditAction.JournalPosted,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.Journal, id: String(journalId) },
          details: {
            type: request.type,
            reference: journal.reference,
            effectiveDate,
            amountCents: this.total(request.entries, EntrySide.Debit),
            ...(reverses && { reverses: reverses.reference }),
          },
        },
        session,
      );
      return { journal, replayed: false };
    } catch (error) {
      // The same key, reversal, reference or account version was committed
      // by someone else meanwhile: on the next try it is visible.
      if ((error as { code?: number }).code === DUPLICATE_KEY) {
        throw new LedgerError(LedgerErrorCode.VersionConflict, "Another posting was written first");
      }
      throw error;
    }
  }

  // One account's cached balance, guarded by the version that was read, the
  // available balance and the status, all in the same update.
  private async moveBalance(entry: IPostEntry, effectiveDate: string, session: ClientSession) {
    const { accountId, side, amountCents } = entry;
    const account = await Account.findById(accountId, null, { session }).lean();
    if (!account) throw new LedgerError(LedgerErrorCode.AccountNotFound, "There is no such account");
    if (account.status !== AccountStatus.Open) throw new LedgerError(LedgerErrorCode.AccountNotOpen, "This account is frozen or closed");
    // PAST_ACTIVITY_SIM is the other side of past activity a Manager adds,
    // each member account in its own date order (owner, 2026-12-25): its
    // own entries come in any order. No job reads its balances by day.
    const anyOrder = account.glCode === GlCode.PastActivity;
    if (!anyOrder && account.lastEffectiveDate && effectiveDate < account.lastEffectiveDate) {
      throw new LedgerError(LedgerErrorCode.InvalidDate, `The effective date ${effectiveDate} is before the account's latest one`);
    }
    // A job read this day's end-of-day balance already (D59). A posting
    // that lost the race to it comes back here on its retry with the
    // clock's new date; one asked for that date can't be posted.
    if (account.closedThrough && effectiveDate <= account.closedThrough) {
      throw new LedgerError(LedgerErrorCode.DayClosed, `The day ${effectiveDate} is closed for this account`);
    }
    const isIncrease = String(side) === String(account.normalSide);
    const deltaCents = isIncrease ? amountCents : -amountCents;
    if (!Number.isSafeInteger(account.balanceCents + deltaCents)) {
      throw new LedgerError(LedgerErrorCode.InvalidJournal, "The balance would be too large");
    }
    const isMemberDebit = account.kind === AccountKind.Member && !isIncrease;
    if (isMemberDebit && account.balanceCents - account.holdsCents < amountCents) {
      throw new LedgerError(LedgerErrorCode.InsufficientFunds, "There isn't enough money available");
    }

    const updated = await Account.findOneAndUpdate(
      {
        _id: account._id,
        version: account.version,
        status: AccountStatus.Open,
        // The close writes this same document, so of the two transactions
        // one is aborted and starts over (D59).
        closedThrough: account.closedThrough ?? null,
        ...(isMemberDebit && {
          $expr: mongoose.trusted({ $gte: [{ $subtract: ["$balanceCents", "$holdsCents"] }, amountCents] }),
        }),
      },
      anyOrder ? { $inc: { balanceCents: deltaCents, version: 1 }, $max: { lastEffectiveDate: effectiveDate } } : { $inc: { balanceCents: deltaCents, version: 1 }, $set: { lastEffectiveDate: effectiveDate } },
      { session, returnDocument: "after" },
    ).lean();
    if (!updated) throw new LedgerError(LedgerErrorCode.VersionConflict, "The account changed during this posting");
    return updated;
  }

  public newReference() {
    return randomCode(config.ledger.referenceAlphabet, config.ledger.referenceLength);
  }

  private checkShape({ type, memo, entries, idempotencyKey, currency = Currency.Usd }: IPostRequest) {
    const problem =
      (!Object.values(JournalType).includes(type) && "unknown journal type") ||
      (currency !== Currency.Usd && "only USD is supported") ||
      ((typeof memo !== "string" || !memo.trim() || memo.length > config.ledger.maxMemoLength) && "a memo is required") ||
      ((typeof idempotencyKey !== "string" || !idempotencyKey || idempotencyKey.length > 200) && "an idempotency key is required") ||
      (entries.some(({ description }) => description !== undefined && (!description.trim() || description.length > config.ledger.maxDescriptionLength)) && "a description can't be empty or too long") ||
      (entries.length < 2 && "a journal needs at least 2 entries") ||
      (entries.some((entry) => !Number.isSafeInteger(entry.amountCents) || entry.amountCents <= 0) && "every amount must be whole cents above 0") ||
      (entries.some((entry) => !Object.values(EntrySide).includes(entry.side)) && "every entry is a debit or a credit") ||
      (entries.some((entry) => !/^[0-9a-f]{24}$/.test(entry.accountId)) && "every entry needs an account") ||
      (new Set(entries.map((entry) => entry.accountId)).size !== entries.length && "an account can appear only once");
    if (problem) throw new LedgerError(LedgerErrorCode.InvalidJournal, problem);
    const debits = this.total(entries, EntrySide.Debit);
    if (!Number.isSafeInteger(debits) || debits !== this.total(entries, EntrySide.Credit)) {
      throw new LedgerError(LedgerErrorCode.InvalidJournal, "debits and credits must be equal");
    }
  }

  private effectiveDate(requested: string | undefined, now: Date) {
    const today = calendarDate.of(now);
    if (requested === undefined) return today;
    if (!calendarDate.isValid(requested)) throw new LedgerError(LedgerErrorCode.InvalidDate, "The effective date must be YYYY-MM-DD");
    if (requested > today) throw new LedgerError(LedgerErrorCode.InvalidDate, "The effective date can't be in the future");
    return requested;
  }

  private total(entries: IPostEntry[], side: EntrySide) {
    return entries.filter((entry) => entry.side === side).reduce((sum, entry) => sum + entry.amountCents, 0);
  }

  // Only what the caller asked for, not today's date filled in: the same
  // request repeated after midnight is still the same request. Descriptions
  // count only where there is one, so hashes from before D41 stay the same.
  private contentHash(request: IPostRequest, reverses?: JournalDocument) {
    const entries = [...request.entries]
      .sort((a, b) => (a.accountId < b.accountId ? -1 : 1))
      .map(({ accountId, side, amountCents, description }) => [accountId, side, amountCents, ...(description ? [description] : [])]);
    const content = [
      request.type,
      request.memo,
      request.currency ?? Currency.Usd,
      request.initiator.type,
      request.initiator.id ?? null,
      request.effectiveDate ?? null,
      reverses ? String(reverses._id) : null,
      entries,
    ];
    return crypto.createHash("sha256").update(JSON.stringify(content)).digest("hex");
  }

  // Before the transaction, not in it: the first two postings ever would
  // otherwise race to create the same account. Also the staff-only seed's
  // first step (Phase 7D): every internal account at $0.00, no journal.
  public async ensureInternalAccounts() {
    await connectDB();
    for (const glCode of Object.values(GlCode)) {
      if (await Account.exists({ glCode })) continue;
      try {
        await Account.create({ kind: AccountKind.Internal, type: AccountType.Gl, glCode, normalSide: NormalSide.Debit, openedOn: calendarDate.today() });
      } catch (error) {
        if ((error as { code?: number }).code !== DUPLICATE_KEY) throw error;
      }
    }
  }
}

export const ledgerService = new LedgerService();
