import { ClientSession, Types } from "mongoose";
import { formatMoment } from "../../../utils/date";
import { formatCents } from "../../../utils/money";
import { AccountStatus, AccountType } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import config from "../config";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { EntrySide, JournalType } from "../ledger/enum";
import { onDuplicateRetry } from "../ledger/error";
import { IPostEntry } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import { MemberStatus } from "../member/enum";
import { MemberDocument } from "../member/interface";
import { memberService } from "../member/service";
import { utils } from "../utils";
import { calendarDate } from "../utils/calendar-date";
import { MEMBER_ROLE } from "../utils/auth";
import { P2pRecipient, RecipientConfirmation, Transfer, TransferUsage } from "./entity";
import { TransferKind, TransferRefusal, TransferStatus } from "./enum";
import { TransferRefused } from "./error";
import { IInternalTransferBody, INewRecipientDto, IP2pRecipient, IP2pTransferBody, IRecipientDto, ITransfer, ITransferContext, ITransferDto } from "./interface";

const MEMO = {
  [TransferKind.Internal]: "Transfer between own accounts",
  [TransferKind.P2p]: "Transfer to another member",
};
const OVERDRAFT_MEMO = "Overdraft protection";
const CONFIRMATION_OVER = "Find the member again: the confirmation is no longer valid. Nothing was sent.";

// What is about to be posted, after every check that isn't about money.
interface Plan {
  kind: TransferKind;
  from: AccountDocument;
  to: AccountDocument;
  amountCents: number;
  note?: string;
  // What each side sees (D41).
  fromText: string;
  toText: string;
  recipient?: MemberDocument;
}

type KnownRecipient = IP2pRecipient & { _id: Types.ObjectId };

// How the first answer to a key is built, now or from the transfer later.
type Answer = (transfer: ITransferDto) => IStoredAnswer;

// Money between accounts, through ledgerService only. Everything is checked
// again inside the transaction: the review screen decides nothing.
class TransferService {
  public async sendInternal(body: IInternalTransferBody, context: ITransferContext, answer: Answer) {
    return this.send(TransferKind.Internal, body, context, answer, (session) => this.planInternal(body, context, session));
  }

  public async sendToMember(body: IP2pTransferBody, context: ITransferContext, answer: Answer) {
    return this.send(TransferKind.P2p, body, context, answer, (session, now, sender) => this.planP2p(body, sender, now, session));
  }

  // Who can be paid under this email or Member number. "own" is the member
  // themselves; null is everything else that doesn't work, with the same
  // reads and the same write as a success (D42, D43).
  public async findRecipient(memberId: string, text: string): Promise<IRecipientDto | "own" | null> {
    const found = await memberService.findByEmailOrNumber(text);
    if (found?.id === memberId) return "own";
    const recipientId = found?.id ?? new Types.ObjectId().toString();
    const checking = await accountService.findOpenChecking(recipientId);
    const now = clock.now();
    const [known, usage] = await Promise.all([this.recipientOf(memberId, recipientId), this.usageOn(calendarDate.of(now), memberId)]);
    const newRecipient = await this.newRecipientLimit(known, now);
    const canReceive = found !== null && found.status === MemberStatus.Active && checking !== null;
    const token = utils.randomToken(32);
    await RecipientConfirmation.create({
      tokenHash: utils.sha256(token),
      memberId,
      recipientMemberId: canReceive ? found.id : null,
      expiresAt: new Date(Date.now() + config.transfers.confirmationMs),
    });
    if (!canReceive) return null;
    return {
      name: memberService.maskedName(found),
      confirmation: token,
      newRecipient,
      leftTodayCents: Math.max(0, config.transfers.p2p.perDayCents - (usage?.sentCents ?? 0)),
    };
  }

  // A refusal leaves a trace, never the note, an email or an account
  // number (D45).
  public async auditRefusal(kind: TransferKind, reason: TransferRefusal, { memberId, sessionId }: Omit<ITransferContext, "key">) {
    await auditService.record({
      actor: { type: AuditActorType.Member, id: memberId, role: MEMBER_ROLE },
      action: AuditAction.TransferRefused,
      outcome: AuditOutcome.Failure,
      target: { type: AuditTargetType.Member, id: memberId },
      sessionId,
      reason,
      details: { kind },
    });
  }

  private async send(
    kind: TransferKind,
    body: IInternalTransferBody | IP2pTransferBody,
    context: ITransferContext,
    answer: Answer,
    plan: (session: ClientSession, now: Date, sender: MemberDocument) => Promise<Plan>,
  ): Promise<IStoredAnswer> {
    const requestHash = idempotencyService.requestHash(kind, body);
    return ledgerService.transaction(async (session) => {
      const earlier = await this.earlierAnswer(context, requestHash, answer, session);
      if (earlier) return earlier;
      // One time for the limits and the postings, also at midnight. Taken
      // after the first read, so no later date can be in this snapshot.
      const now = clock.now();
      const sender = await memberService.findActiveById(context.memberId, session);
      if (!sender) throw new TransferRefused(TransferRefusal.MemberNotActive, 403, "Your membership can't move money right now. Nothing moved.");
      return this.post(await plan(session, now, sender), now, context, requestHash, answer, session);
    });
  }

  // The answer this key already got (D39). Looked up before anything else,
  // so a repeat is answered even if the money or the confirmation is gone.
  private async earlierAnswer({ memberId, key }: ITransferContext, requestHash: string, answer: Answer, session: ClientSession) {
    const stored = await idempotencyService.find(this.scope(memberId), key, session);
    const transfer = stored ? null : await Transfer.findOne({ memberId, idempotencyKey: key }, null, { session }).lean();
    const before = stored ?? transfer;
    if (!before) return null;
    if (before.requestHash !== requestHash) {
      throw new TransferRefused(TransferRefusal.KeyMismatch, 422, "This request was already used for a different transfer. Nothing moved.");
    }
    if (stored) return { status: stored.responseStatus, body: stored.responseBody };
    const accounts = await accountService.listForMember(memberId, session);
    return answer(this.toDto(transfer!, accounts));
  }

  private async planInternal({ fromAccountId, toAccountId, amountCents }: IInternalTransferBody, { memberId }: ITransferContext, session: ClientSession): Promise<Plan> {
    const [from, to] = await this.ownAccounts(memberId, [fromAccountId, toAccountId], session);
    if (from.id === to.id) {
      throw new TransferRefused(TransferRefusal.SameAccount, 400, "Choose two different accounts.", { field: "toAccountId" });
    }
    this.checkOpen(to, "toAccountId");
    const { perTransferCents } = config.transfers.internal;
    if (amountCents > perTransferCents) {
      throw new TransferRefused(TransferRefusal.OverTransferLimit, 422, `You can move up to ${formatCents(perTransferCents)} between your accounts at a time.`, {
        field: "amountCents",
        limitCents: perTransferCents,
      });
    }
    return { kind: TransferKind.Internal, from, to, amountCents, fromText: `To ${this.nameOf(to)}`, toText: `From ${this.nameOf(from)}` };
  }

  private async planP2p({ fromAccountId, confirmation, amountCents, note }: IP2pTransferBody, sender: MemberDocument, now: Date, session: ClientSession): Promise<Plan> {
    const memberId: string = sender.id;
    const [from] = await this.ownAccounts(memberId, [fromAccountId], session);
    const confirmed = await RecipientConfirmation.findOne({ tokenHash: utils.sha256(confirmation) }, null, { session }).lean();
    if (!confirmed?.recipientMemberId || String(confirmed.memberId) !== memberId || confirmed.expiresAt.getTime() <= Date.now()) {
      throw new TransferRefused(TransferRefusal.ConfirmationInvalid, 409, CONFIRMATION_OVER, { field: "recipient" });
    }
    const recipientId = String(confirmed.recipientMemberId);
    const [recipient, to] = [
      await memberService.findActiveById(recipientId, session),
      await accountService.findOpenChecking(recipientId, session),
    ];
    if (!recipient || !to || recipientId === memberId) {
      throw new TransferRefused(TransferRefusal.RecipientUnavailable, 409, CONFIRMATION_OVER, { field: "recipient" });
    }
    await this.checkLimits(memberId, recipientId, amountCents, now, session);
    const withNote = (text: string) => (note ? `${text} · ${note}` : text);
    return {
      kind: TransferKind.P2p,
      from,
      to,
      amountCents,
      note,
      recipient,
      fromText: withNote(`To ${memberService.maskedName(recipient)}`),
      toText: withNote(`From ${memberService.maskedName(sender)}`),
    };
  }

  private async checkLimits(memberId: string, recipientMemberId: string, amountCents: number, now: Date, session: ClientSession) {
    const { perTransferCents, perDayCents, newRecipientCents } = config.transfers.p2p;
    const usage = await this.usageOn(calendarDate.of(now), memberId, session);
    const leftTodayCents = Math.max(0, perDayCents - (usage?.sentCents ?? 0));
    const left = `You have ${formatCents(leftTodayCents)} left to send today.`;
    const refuse = (reason: TransferRefusal, limitCents: number, message: string) =>
      new TransferRefused(reason, 422, `${message} ${left}`, { field: "amountCents", limitCents, leftTodayCents });
    if (amountCents > perTransferCents) {
      throw refuse(TransferRefusal.OverTransferLimit, perTransferCents, `You can send up to ${formatCents(perTransferCents)} to another member at a time.`);
    }
    const newRecipient = await this.newRecipientLimit(await this.recipientOf(memberId, recipientMemberId, session), now, session);
    if (newRecipient && amountCents > newRecipient.leftCents) {
      const leftCents = Math.min(newRecipient.leftCents, leftTodayCents);
      const { endsAt } = newRecipient;
      throw new TransferRefused(
        TransferRefusal.OverNewRecipientLimit,
        422,
        `In the first 24 hours after your first transfer to someone, you can send them up to ${formatCents(newRecipientCents)} in all. You can send them ${formatCents(leftCents)} now.${endsAt ? ` This limit ends on ${formatMoment(endsAt)}.` : ""}`,
        { field: "amountCents", limitCents: newRecipientCents, leftTodayCents, leftCents, endsAt },
      );
    }
    if (amountCents > leftTodayCents) {
      throw refuse(TransferRefusal.OverDailyLimit, perDayCents, `You can send up to ${formatCents(perDayCents)} a day to other members.`);
    }
  }

  private async post(plan: Plan, now: Date, { memberId, sessionId, key }: ITransferContext, requestHash: string, answer: Answer, session: ClientSession) {
    const { kind, from, to, amountCents, note, recipient } = plan;
    const effectiveDate = calendarDate.of(now);
    const own = await accountService.listForMember(memberId, session);
    this.checkOpen(from, "fromAccountId");
    const savings = own.find((account) => account.type === AccountType.Savings);
    const overdraftCents = this.missingFromSavings(plan, savings);

    const transferId = new Types.ObjectId();
    const journalKey = `transfer:${memberId}:${key}`;
    const move = async (type: JournalType, memo: string, idempotencyKey: string, entries: IPostEntry[]) => {
      const { journal, replayed } = await ledgerService.post(
        { type, memo, initiator: { type: AuditActorType.Member, id: memberId }, idempotencyKey, effectiveDate, relatedId: transferId.toString(), entries },
        session,
      );
      // Can't happen: the transfer with this key would have been found.
      if (replayed) throw new Error("A journal exists for this key without its transfer");
      return journal;
    };

    const journalIds: Types.ObjectId[] = [];
    if (overdraftCents > 0) {
      const journal = await move(JournalType.OverdraftProtection, OVERDRAFT_MEMO, `${journalKey}:overdraft`, [
        { accountId: savings!.id, side: EntrySide.Debit, amountCents: overdraftCents, description: `${OVERDRAFT_MEMO} to ${this.nameOf(from)}` },
        { accountId: from.id, side: EntrySide.Credit, amountCents: overdraftCents, description: `${OVERDRAFT_MEMO} from ${this.nameOf(savings!)}` },
      ]);
      journalIds.push(journal._id);
    }
    const main = await move(kind === TransferKind.P2p ? JournalType.P2pTransfer : JournalType.InternalTransfer, MEMO[kind], journalKey, [
      { accountId: from.id, side: EntrySide.Debit, amountCents, description: plan.fromText },
      { accountId: to.id, side: EntrySide.Credit, amountCents, description: plan.toText },
    ]);
    journalIds.push(main._id);

    if (recipient) await this.countTowardsLimits(memberId, recipient.id, transferId, amountCents, now, session);
    const [transfer] = await onDuplicateRetry("This key was used a moment ago", () =>
      Transfer.create(
        [
          {
            _id: transferId,
            reference: main.reference,
            kind,
            status: TransferStatus.Posted,
            memberId,
            fromAccountId: from._id,
            toAccountId: to._id,
            ...(recipient && { recipientMemberId: recipient._id, recipientName: memberService.maskedName(recipient) }),
            amountCents,
            overdraftCents,
            ...(note && { note }),
            effectiveDate,
            journalIds,
            idempotencyKey: key,
            requestHash,
            createdAt: now,
          },
        ],
        { session },
      ),
    );
    const result = answer(this.toDto(transfer, own));
    await idempotencyService.store(this.scope(memberId), key, requestHash, result, session);
    await auditService.record(
      {
        actor: { type: AuditActorType.Member, id: memberId, role: MEMBER_ROLE },
        action: AuditAction.TransferPosted,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.Transfer, id: transferId.toString() },
        sessionId,
        details: { kind, reference: transfer.reference, amountCents, overdraftCents },
      },
      session,
    );
    return result;
  }

  // 0 when the account has enough. Exactly what is missing when overdraft
  // protection covers it (E10). Otherwise the transfer is refused.
  private missingFromSavings({ kind, from, amountCents }: Plan, savings: AccountDocument | undefined) {
    const availableCents = this.available(from);
    if (amountCents <= availableCents) return 0;
    const missingCents = amountCents - availableCents;
    const isProtected = kind === TransferKind.P2p && from.type === AccountType.Checking && Boolean(from.overdraftProtection);
    if (isProtected && savings?.status === AccountStatus.Open && this.available(savings) >= missingCents) return missingCents;
    const message = isProtected
      ? `You have ${formatCents(availableCents)} available in checking, and your savings can't cover the rest. Nothing moved.`
      : `You have ${formatCents(availableCents)} available in this account. Nothing moved.`;
    throw new TransferRefused(TransferRefusal.InsufficientFunds, 422, message, { field: "amountCents", availableCents });
  }

  // Both records make a transfer that ran at the same time start over on
  // the new numbers (D40).
  private async countTowardsLimits(memberId: string, recipientMemberId: string, transferId: Types.ObjectId, amountCents: number, now: Date, session: ClientSession) {
    const date = calendarDate.of(now);
    const usage = await this.usageOn(date, memberId, session);
    await onDuplicateRetry("Another transfer counted towards the limit first", async () => {
      if (!usage) {
        await TransferUsage.create([{ memberId, kind: TransferKind.P2p, date, sentCents: amountCents, count: 1 }], { session });
      } else {
        const { modifiedCount } = await TransferUsage.updateOne({ _id: usage._id, sentCents: usage.sentCents }, { $inc: { sentCents: amountCents, count: 1 } }, { session });
        if (modifiedCount !== 1) throw new Error("The day's usage changed inside its own transaction");
      }
      const known = await this.recipientOf(memberId, recipientMemberId, session);
      if (!known) {
        await P2pRecipient.create([{ memberId, recipientMemberId, firstTransferId: transferId, firstDayCents: amountCents, createdAt: now }], { session });
      } else if (now.getTime() < this.newRecipientUntil(known)) {
        const firstDayCents = (await this.firstDayCents(known, session)) + amountCents;
        await P2pRecipient.updateOne({ _id: known._id }, { $set: { firstDayCents } }, { session });
      }
    });
  }

  // How much may still go to someone new (D47), or null when the first 24
  // hours are over.
  private async newRecipientLimit(known: KnownRecipient | null, now: Date, session?: ClientSession): Promise<INewRecipientDto | null> {
    const { newRecipientCents } = config.transfers.p2p;
    if (!known) return { leftCents: newRecipientCents, endsAt: null };
    const until = this.newRecipientUntil(known);
    if (now.getTime() >= until) return null;
    return { leftCents: Math.max(0, newRecipientCents - (await this.firstDayCents(known, session))), endsAt: new Date(until).toISOString() };
  }

  private newRecipientUntil({ createdAt }: KnownRecipient) {
    return createdAt.getTime() + config.transfers.p2p.newRecipientMs;
  }

  // A record from before D47 has no total: its transfers do.
  private async firstDayCents(known: KnownRecipient, session?: ClientSession) {
    if (known.firstDayCents !== undefined) return known.firstDayCents;
    const { memberId, recipientMemberId } = known;
    const sent = await Transfer.find({ memberId, recipientMemberId }, { amountCents: 1, createdAt: 1 }, { session }).lean();
    return sent.filter(({ createdAt }) => createdAt.getTime() < this.newRecipientUntil(known)).reduce((sum, { amountCents }) => sum + amountCents, 0);
  }

  private recipientOf(memberId: string, recipientMemberId: string, session?: ClientSession): Promise<KnownRecipient | null> {
    return P2pRecipient.findOne({ memberId, recipientMemberId }, null, { session }).lean();
  }

  private usageOn(date: string, memberId: string, session?: ClientSession) {
    return TransferUsage.findOne({ memberId, kind: TransferKind.P2p, date }, null, { session }).lean();
  }

  // Someone else's account, an internal one and an unknown id: one 404.
  private async ownAccounts(memberId: string, ids: string[], session: ClientSession) {
    const own = await accountService.listForMember(memberId, session);
    return ids.map((id) => {
      const account = own.find(({ publicId }) => publicId === id);
      if (!account) throw new TransferRefused(TransferRefusal.AccountNotFound, 404, "We couldn't find that.");
      return account;
    });
  }

  private checkOpen(account: AccountDocument, field: string) {
    if (account.status === AccountStatus.Open) return;
    throw new TransferRefused(TransferRefusal.AccountNotOpen, 422, "This account can't be used for transfers right now. Nothing moved.", { field });
  }

  private available(account: AccountDocument) {
    return Math.max(0, account.balanceCents - account.holdsCents);
  }

  private nameOf(account: AccountDocument) {
    return `${account.type} ${accountService.maskedNumber(account)}`;
  }

  private scope(memberId: string) {
    return `member:${memberId}`;
  }

  // The same whether the transfer was just made or is read back later.
  private toDto(transfer: ITransfer, own: AccountDocument[]): ITransferDto {
    const accountDto = (id: Types.ObjectId) => {
      const account = own.find((candidate) => candidate.id === String(id));
      return account ? { id: account.publicId!, type: account.type, maskedNumber: accountService.maskedNumber(account) } : null;
    };
    return {
      reference: transfer.reference,
      kind: transfer.kind,
      status: transfer.status,
      amountCents: transfer.amountCents,
      overdraftCents: transfer.overdraftCents,
      effectiveDate: transfer.effectiveDate,
      from: accountDto(transfer.fromAccountId)!,
      to: transfer.kind === TransferKind.Internal ? accountDto(transfer.toAccountId) : null,
      recipientName: transfer.recipientName ?? null,
      note: transfer.note ?? null,
    };
  }
}

export const transferService = new TransferService();
