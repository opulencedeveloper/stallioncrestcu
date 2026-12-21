import crypto from "node:crypto";
import mongoose, { ClientSession, Types } from "mongoose";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import config from "../config";
import { LedgerErrorCode } from "../ledger/enum";
import { LedgerError, onDuplicateRetry } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import Member from "../member/entity";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import { MEMBER_ROLE } from "../utils/auth";
import { calendarDate } from "../utils/calendar-date";
import { password } from "../utils/password";
import { randomCode } from "../utils/random-code";
import Card from "./entity";
import { CardRefusal, CardStatus } from "./enum";
import { CardRefused } from "./error";
import { ICard, ICardChange, ICardDto, ICardListDto } from "./interface";
import { cardRules } from "./rules";

const MASK = "•••• ";
type StoredCard = ICard & { _id: Types.ObjectId };
type Actor = { memberId: string; sessionId: string };

// Virtual debit cards (D56). Nothing here makes, stores or sends a full card
// number: a card has a random last 4 and nothing more. There are no card
// payments, so a card's state changes only its status.
class CardService {
  // A new card for a checking account, in the caller's transaction: when
  // checking opens, at a sign-in or in the seed for an older one, and as a
  // replacement for a lost one. A last 4 already used by the member, or a
  // second current card, aborts the transaction, which runs again.
  public async issue(memberId: string, accountId: Types.ObjectId | string, session: ClientSession, replaces?: StoredCard): Promise<StoredCard> {
    const member = await Member.findById(memberId, { firstName: 1, lastName: 1 }, { session }).lean();
    const name = (member && cardRules.nameOnCard(member.firstName, member.lastName, config.cards.maxNameLength)) || "CARDHOLDER";
    const today = calendarDate.of(clock.now());
    const [year, month] = today.split("-").map(Number);
    const [created] = await onDuplicateRetry("A card with this last 4 or for this account was made first", () =>
      Card.create(
        [
          {
            publicId: randomCode(config.accounts.publicIdAlphabet, config.cards.publicIdLength),
            memberId,
            accountId,
            last4: String(crypto.randomInt(0, 10_000)).padStart(4, "0"),
            expMonth: month,
            expYear: year + config.cards.yearsValid,
            nameOnCard: name,
            status: CardStatus.Active,
            current: true,
            pinHash: null,
            pinSetAt: null,
            replacesCardId: replaces?._id ?? null,
            replacedById: null,
            lostAt: null,
            revision: 0,
            createdAt: new Date(),
          },
        ],
        { session },
      ),
    );
    await auditService.record(
      {
        actor: replaces ? { type: AuditActorType.Member, id: memberId, role: MEMBER_ROLE } : { type: AuditActorType.System },
        action: AuditAction.CardIssued,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.Card, id: String(created._id) },
        details: { last4: created.last4, ...(replaces && { replaces: String(replaces._id) }) },
      },
      session,
    );
    return created.toObject();
  }

  // Members whose checking existed before cards: at a completed sign-in and
  // in the seed, through the same code, exactly once (as D34). A checking
  // account that ever had a card has one that isn't lost.
  public async issueIfMissing(memberId: string, session?: ClientSession): Promise<boolean> {
    const work = async (inner: ClientSession) => {
      const checking = await accountService.findChecking(memberId, inner);
      if (!checking || (await Card.exists({ accountId: checking._id }).session(inner))) return false;
      await this.issue(memberId, checking._id, inner);
      return true;
    };
    if (session) return work(session);
    const checking = await accountService.findChecking(memberId);
    if (!checking || (await Card.exists({ accountId: checking._id }))) return false;
    return ledgerService.transaction(work);
  }

  // The seed only (owner, 2026-12-21): the name on a seeded member's cards,
  // when it is still exactly the old one. Nothing else on a card changes.
  public async replaceNameOnCard(memberId: string, from: string, to: string, session: ClientSession): Promise<boolean> {
    const result = await Card.updateMany({ memberId, nameOnCard: from }, { $set: { nameOnCard: to } }, { session });
    return result.modifiedCount > 0;
  }

  public async list(memberId: string, needsCode: boolean): Promise<ICardListDto> {
    const cards = await Card.find({ memberId }).sort({ createdAt: -1, _id: -1 }).lean();
    const accounts = await this.accountsOf(memberId);
    const current = cards.find((card) => card.current);
    return {
      current: current ? this.toDto(current, accounts) : null,
      lost: cards.filter((card) => card.status === CardStatus.Lost).map((card) => this.toDto(card, accounts)),
      needsCode,
    };
  }

  // Null for another member's and for none at all (SEC-009).
  public async get(memberId: string, publicId: string): Promise<ICardDto | null> {
    const card = await Card.findOne({ publicId, memberId }).lean();
    return card ? this.toDto(card, await this.accountsOf(memberId)) : null;
  }

  // Freeze or unfreeze. Pressing twice, or two at once, change it once: the
  // second finds it already so and changes nothing.
  public async setFrozen(actor: Actor, publicId: string, frozen: boolean): Promise<ICardChange> {
    return ledgerService.transaction(async (session) => {
      const card = await this.find(actor.memberId, publicId, session);
      if (card.status === CardStatus.Lost) throw new CardRefused(CardRefusal.Lost);
      const target = frozen ? CardStatus.Frozen : CardStatus.Active;
      if (card.status === target) return { card: this.toDto(card, await this.accountsOf(actor.memberId, session)), changed: false };
      const updated = await this.update(card, { status: target }, session);
      await this.audit(actor, frozen ? AuditAction.CardFrozen : AuditAction.CardUnfrozen, updated, session);
      await notificationService.notify(
        {
          memberId: actor.memberId,
          kind: frozen ? NotificationKind.CardFrozen : NotificationKind.CardUnfrozen,
          title: frozen ? "Card frozen" : "Card unfrozen",
          body: frozen
            ? `Your debit card ${MASK}${updated.last4} is frozen. Unfreeze it on the Cards page whenever you like.`
            : `Your debit card ${MASK}${updated.last4} is active again.`,
          link: { type: NotificationLinkType.Card, id: updated.publicId },
        },
        session,
      );
      return { card: this.toDto(updated, await this.accountsOf(actor.memberId, session)), changed: true };
    });
  }

  // Lost for good, and a replacement at once in the same transaction. The
  // same card twice or at once makes one replacement: the unique current
  // card lets only one commit, and the other finds it lost. At most 3 a
  // New York day per member, counted inside the transaction.
  public async reportLost(actor: Actor, publicId: string): Promise<ICardChange & { notificationId?: string }> {
    return ledgerService.transaction(async (session) => {
      const card = await this.find(actor.memberId, publicId, session);
      const accounts = await this.accountsOf(actor.memberId, session);
      if (card.status === CardStatus.Lost) {
        const replacement = card.replacedById ? await Card.findById(card.replacedById, null, { session }).lean() : null;
        return { card: this.toDto(card, accounts), replacement: replacement && this.toDto(replacement, accounts), changed: false };
      }
      const now = clock.now();
      const dayStart = calendarDate.momentOf(calendarDate.of(now), 0);
      const reportedToday = await Card.countDocuments({ memberId: actor.memberId, status: CardStatus.Lost, lostAt: mongoose.trusted({ $gte: dayStart }) }).session(session);
      if (reportedToday >= config.cards.maxLostReportsPerDay) throw new CardRefused(CardRefusal.TooManyReports);
      const lost = await this.update(card, { status: CardStatus.Lost, lostAt: now }, session, { current: 1 });
      const replacement = await this.issue(actor.memberId, card.accountId, session, lost);
      const linked = await this.update(lost, { replacedById: replacement._id }, session);
      await this.audit(actor, AuditAction.CardReportedLost, linked, session, { replacement: String(replacement._id) });
      const notificationId = await notificationService.notify(
        {
          memberId: actor.memberId,
          kind: NotificationKind.CardLost,
          title: "Card reported lost",
          body: `Your debit card ${MASK}${lost.last4} is reported lost and can't be used again. Your new card ${MASK}${replacement.last4} is ready; set a PIN for it on the Cards page.`,
          link: { type: NotificationLinkType.Card, id: replacement.publicId },
          withEmail: true,
        },
        session,
      );
      return { card: this.toDto(linked, accounts), replacement: this.toDto(replacement, accounts), changed: true, notificationId };
    });
  }

  // The caller has checked the password (and code) already. The PIN is
  // hashed before the transaction and never kept, logged or returned.
  public async setPin(actor: Actor, publicId: string, pin: string, pinAgain: string): Promise<{ card: ICardDto; notificationId: string }> {
    const checked = await this.find(actor.memberId, publicId);
    if (checked.status === CardStatus.Lost) throw new CardRefused(CardRefusal.Lost);
    const problem = cardRules.pinProblem(pin, pinAgain, checked.last4);
    if (problem) throw new CardRefused(CardRefusal.WeakPin, problem);
    const pinHash = await password.hash(pin);
    return ledgerService.transaction(async (session) => {
      const card = await this.find(actor.memberId, publicId, session);
      if (card.status === CardStatus.Lost) throw new CardRefused(CardRefusal.Lost);
      const hadPin = Boolean(card.pinSetAt);
      const updated = await this.update(card, { pinHash, pinSetAt: new Date() }, session);
      await this.audit(actor, hadPin ? AuditAction.CardPinChanged : AuditAction.CardPinSet, updated, session);
      const notificationId = await notificationService.notify(
        {
          memberId: actor.memberId,
          kind: hadPin ? NotificationKind.CardPinChanged : NotificationKind.CardPinSet,
          title: hadPin ? "Card PIN changed" : "Card PIN set",
          body: `The PIN of your debit card ${MASK}${updated.last4} was ${hadPin ? "changed" : "set"}. If this wasn't you, freeze the card and reset your password.`,
          link: { type: NotificationLinkType.Card, id: updated.publicId },
          withEmail: true,
        },
        session,
      );
      return { card: this.toDto(updated, await this.accountsOf(actor.memberId, session)), notificationId };
    });
  }

  // Only for the PIN check: the card's last 4 without its pin.
  public async findForMember(memberId: string, publicId: string) {
    return Card.findOne({ publicId, memberId }).lean();
  }

  public async audit(actor: Actor, action: AuditAction, card: StoredCard, session?: ClientSession, details: Record<string, unknown> = {}, outcome = AuditOutcome.Success, reason?: string) {
    await auditService.record(
      {
        actor: { type: AuditActorType.Member, id: actor.memberId, role: MEMBER_ROLE },
        action,
        outcome,
        target: { type: AuditTargetType.Card, id: String(card._id) },
        sessionId: actor.sessionId,
        reason: reason ?? null,
        details: { last4: card.last4, status: card.status, ...details },
      },
      session,
    );
  }

  private async find(memberId: string, publicId: string, session?: ClientSession): Promise<StoredCard> {
    const card = await Card.findOne({ publicId, memberId }, null, { session }).lean();
    if (!card) throw new CardRefused(CardRefusal.NotFound);
    return card;
  }

  // Only from the revision that was read: two changes at once can't both
  // win, and the loser's transaction starts over on fresh data.
  private async update(card: StoredCard, $set: Partial<ICard>, session: ClientSession, $unset?: Record<string, 1>): Promise<StoredCard> {
    const updated = await Card.findOneAndUpdate(
      { _id: card._id, revision: card.revision },
      { $set, ...($unset && { $unset }), $inc: { revision: 1 } },
      { session, returnDocument: "after" },
    ).lean();
    if (!updated) throw new LedgerError(LedgerErrorCode.VersionConflict, "The card changed at the same moment");
    return updated;
  }

  private async accountsOf(memberId: string, session?: ClientSession) {
    const accounts = await accountService.listForMember(memberId, session);
    return new Map(accounts.map((account) => [account.id, account]));
  }

  private toDto(card: StoredCard, accounts: Map<string, Awaited<ReturnType<typeof accountService.listForMember>>[number]>): ICardDto {
    const account = accounts.get(String(card.accountId));
    return {
      id: card.publicId,
      last4: card.last4,
      maskedNumber: `${MASK}${card.last4}`,
      expMonth: card.expMonth,
      expYear: card.expYear,
      nameOnCard: card.nameOnCard,
      status: card.status,
      hasPin: Boolean(card.pinSetAt),
      lostOn: card.lostAt ? calendarDate.of(card.lostAt) : null,
      accountId: account?.publicId ?? "",
      accountMaskedNumber: account ? accountService.maskedNumber(account) : "",
    };
  }
}

export const cardService = new CardService();
