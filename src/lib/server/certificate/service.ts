import { ClientSession, Types } from "mongoose";
import { formatLongDate } from "../../../utils/date";
import { formatCents, formatRate } from "../../../utils/money";
import { AccountStatus, AccountType, CertificateAction, CertificateTermResult, GlCode } from "../account/enum";
import { AccountDocument, ICertificate, ICertificateTerm } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import config from "../config";
import { IStoredAnswer } from "../idempotency/interface";
import { idempotencyService } from "../idempotency/service";
import { interestService } from "../interest/service";
import { JobName } from "../job/enum";
import { dayBalances } from "../ledger/day-balances";
import { EntrySide, JournalType } from "../ledger/enum";
import { IInitiator } from "../ledger/interface";
import { ledgerService } from "../ledger/service";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import { TransferRefusal } from "../transfer/enum";
import { TransferRefused } from "../transfer/error";
import { ITransferContext } from "../transfer/interface";
import { transferRules } from "../transfer/rules";
import { MEMBER_ROLE } from "../utils/auth";
import { calendarDate } from "../utils/calendar-date";
import { ICertificateDto, ICertificateQuoteDto, ICloseCertificateBody, ICloseQuoteDto, IMaturityChoiceBody, IOpenCertificateBody } from "./interface";
import { certificateRules } from "./rules";

const OPEN_MEMO = "Certificate opened";
const PENALTY_MEMO = "Early withdrawal penalty";
const PAYOUT_MEMO = "Certificate paid out";
const NOT_OPEN = "This certificate is closed. Nothing moved.";
const JOB: IInitiator = { type: AuditActorType.Job, id: JobName.CertificateMaturity };

// How the first answer to a key is built, now or from the certificate later.
type Answer = (dto: ICertificateDto) => IStoredAnswer;

// Share certificates (D60-D62): opening, the maturity choice, closing early,
// and the jobs `certificate-maturity` and `certificate-notice`. Money moves
// only through ledgerService, in one transaction with everything it causes,
// and everything is checked again inside it.
class CertificateService {
  // What a certificate opened today would be, for the review (D60).
  public async quote(memberId: string, amountCents: number | null): Promise<ICertificateQuoteDto> {
    const today = calendarDate.today();
    const { rateBps, apyBps } = certificateRules.rateOn(today);
    const { termMonths, penaltyDays, graceDays, minOpenCents, maxOpenCents, maxOpen } = config.certificates;
    const openCount = (await accountService.certificateSlots(memberId)).length;
    return {
      rateBps,
      apyBps,
      termMonths,
      startedOn: today,
      maturesOn: certificateRules.maturityOf(today),
      penaltyCents: amountCents === null ? null : certificateRules.penaltyCents(amountCents, rateBps),
      penaltyDays,
      graceDays,
      minOpenCents,
      maxOpenCents,
      openCount,
      maxOpen,
    };
  }

  public async open(body: IOpenCertificateBody, context: ITransferContext, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction(async (session) => {
      const { memberId, sessionId, key } = context;
      const requestHash = idempotencyService.requestHash("certificate", this.flat(body));
      const earlier = await this.earlierOpen(memberId, key, requestHash, answer, session);
      if (earlier) return earlier;
      // After the first read, so no later date can be in this snapshot.
      const today = calendarDate.of(clock.now());
      await transferRules.activeMember(memberId, session);
      if (!body.termsAccepted) throw new TransferRefused(TransferRefusal.TermsNotAccepted, 422, "Tick “I've read the certificate terms” to open it. Nothing moved.", { field: "termsAccepted" });
      const [from] = await transferRules.ownAccounts(memberId, [body.fromAccountId], session);
      transferRules.checkOpen(from, "fromAccountId");
      this.checkAmount(body.amountCents);
      const to = await this.choiceAccount(memberId, body.maturity, session);
      const slot = await this.freeSlot(memberId, session);
      const availableCents = transferRules.available(from);
      if (body.amountCents > availableCents) throw transferRules.notEnough(availableCents);

      const { rateBps, apyBps } = certificateRules.rateOn(today);
      const maturesOn = certificateRules.maturityOf(today);
      const certificate: ICertificate = {
        termMonths: config.certificates.termMonths,
        term: 1,
        slot,
        startedOn: today,
        maturesOn,
        rateBps,
        apyBps,
        startingBalanceCents: body.amountCents,
        graceEndsOn: null,
        choice: { action: body.maturity.action, toAccountId: to?._id ?? null },
        noticedTerm: 0,
        fromAccountId: from._id,
        openKey: key,
        openRequestHash: requestHash,
        revision: 0,
        terms: [{ term: 1, startedOn: today, maturesOn, rateBps, apyBps, startingBalanceCents: body.amountCents, endedOn: null, result: null, note: null }],
        closedOn: null,
      };
      const account = await accountService.createCertificate(memberId, certificate, today, session);
      const { journal, replayed } = await ledgerService.post(
        {
          type: JournalType.CertificateOpen,
          memo: OPEN_MEMO,
          initiator: { type: AuditActorType.Member, id: memberId },
          idempotencyKey: `certificate-open:${memberId}:${key}`,
          relatedId: account.id,
          entries: [
            { accountId: from.id, side: EntrySide.Debit, amountCents: body.amountCents, description: `To certificate ${accountService.maskedNumber(account)}` },
            { accountId: account.id, side: EntrySide.Credit, amountCents: body.amountCents, description: `From ${transferRules.nameOf(from)}` },
          ],
        },
        session,
      );
      // Can't happen: the certificate with this key would have been found.
      if (replayed) throw new Error("A certificate's opening journal exists without its certificate");
      await notificationService.notify(
        {
          memberId,
          kind: NotificationKind.CertificateOpened,
          title: "Certificate opened",
          body: `Your certificate ${accountService.maskedNumber(account)} opened with ${formatCents(body.amountCents)} at an interest rate of ${formatRate(rateBps)} (APY ${formatRate(apyBps)}). It matures on ${formatLongDate(maturesOn)}.`,
          link: { type: NotificationLinkType.Account, id: account.publicId },
          journalId: String(journal._id),
        },
        session,
      );
      await this.audit(AuditAction.CertificateOpened, account, { type: AuditActorType.Member, id: memberId }, session, sessionId, {
        amountCents: body.amountCents,
        rateBps,
        fromAccountId: from.id,
        choice: body.maturity.action,
      });
      const result = answer(await this.toDto(account, session, body.amountCents));
      await idempotencyService.store(this.scope(memberId), key, requestHash, result, session);
      return result;
    });
  }

  // Until the day before maturity (D61). Moves no money.
  public async changeChoice(memberId: string, publicId: string, body: IMaturityChoiceBody, sessionId: string): Promise<ICertificateDto | null> {
    return ledgerService.transaction(async (session) => {
      const account = await this.findOwn(memberId, publicId, session);
      if (!account) return null;
      const certificate = account.certificate!;
      const today = calendarDate.of(clock.now());
      if (account.status !== AccountStatus.Open) throw new TransferRefused(TransferRefusal.CertificateNotOpen, 422, "This certificate is closed, so there is nothing to choose.");
      if (!certificateRules.canChangeChoice(certificate, today)) {
        throw new TransferRefused(TransferRefusal.ChoiceLocked, 422, "This certificate matures today, so the choice can't change any more.", { field: "action" });
      }
      const to = await this.choiceAccount(memberId, body, session);
      const choice = { action: body.action, toAccountId: to?._id ?? null };
      await this.bump(account, { "certificate.choice": choice }, session);
      await this.audit(AuditAction.CertificateChoiceChanged, account, { type: AuditActorType.Member, id: memberId }, session, sessionId, { choice: body.action });
      certificate.choice = choice;
      return this.toDto(account, session);
    });
  }

  // The exact figures of a close now, for the confirm dialog (D62). The
  // close works them out again and has the last word.
  public async closeQuote(memberId: string, publicId: string): Promise<ICloseQuoteDto | null> {
    const account = await this.findOwn(memberId, publicId);
    if (!account) return null;
    if (account.status !== AccountStatus.Open) throw new TransferRefused(TransferRefusal.CertificateNotOpen, 422, NOT_OPEN);
    const today = calendarDate.today();
    return this.closeFigures(account, today);
  }

  public async close(publicId: string, body: ICloseCertificateBody, context: ITransferContext, answer: Answer): Promise<IStoredAnswer> {
    return ledgerService.transaction(async (session) => {
      const { memberId, sessionId, key } = context;
      const requestHash = idempotencyService.requestHash("certificate-close", { ...body, certificate: publicId });
      const stored = await idempotencyService.find(this.scope(memberId), key, session);
      if (stored) {
        if (stored.requestHash !== requestHash) throw this.keyUsed();
        return { status: stored.responseStatus, body: stored.responseBody };
      }
      const account = await this.findOwn(memberId, publicId, session);
      if (!account) throw new TransferRefused(TransferRefusal.AccountNotFound, 404, "We couldn't find that.");
      const certificate = account.certificate!;
      // After 48 hours the stored answer is gone; the certificate keeps the key.
      if (certificate.closeKey === key) {
        if (certificate.closeRequestHash !== requestHash) throw this.keyUsed();
        return answer(await this.toDto(account, session));
      }
      const today = calendarDate.of(clock.now());
      await transferRules.activeMember(memberId, session);
      if (account.status !== AccountStatus.Open) throw new TransferRefused(TransferRefusal.CertificateNotOpen, 422, NOT_OPEN);
      const [to] = await transferRules.ownAccounts(memberId, [body.toAccountId], session, ["toAccountId"]);
      transferRules.checkOpen(to, "toAccountId");

      const by: IInitiator = { type: AuditActorType.Member, id: memberId };
      const before = certificate.maturesOn < today ? certificate.maturesOn : today;
      const final = await interestService.postFinalIn(account, before, today, by, session);
      const balanceCents = account.balanceCents + final.paidCents;
      const penaltyCents = today >= certificate.maturesOn ? 0 : certificateRules.penaltyToday(certificate, today, balanceCents);
      const prefix = `certificate-close:${account.id}:${certificate.term}`;
      const journalIds: Types.ObjectId[] = final.journalId ? [final.journalId] : [];
      if (penaltyCents > 0) {
        journalIds.push(
          await this.move(JournalType.CertificatePenalty, PENALTY_MEMO, prefix, account.id, await accountService.internalId(GlCode.FeeIncome, session), penaltyCents, by, session, {
            debit: PENALTY_MEMO,
          }),
        );
      }
      const payoutCents = balanceCents - penaltyCents;
      let payoutJournal: Types.ObjectId | null = null;
      if (payoutCents > 0) {
        payoutJournal = await this.move(JournalType.CertificatePayout, PAYOUT_MEMO, `${prefix}:payout`, account.id, to.id, payoutCents, by, session, {
          debit: `To ${transferRules.nameOf(to)}`,
          credit: `From certificate ${accountService.maskedNumber(account)}`,
        });
        journalIds.push(payoutJournal);
      }
      // On or after the maturity date the term is over: no penalty, paid out.
      const hasMatured = today >= certificate.maturesOn;
      const result = hasMatured ? CertificateTermResult.PaidOut : certificateRules.isInGrace(certificate, today) ? CertificateTermResult.ClosedInGrace : CertificateTermResult.ClosedEarly;
      await this.closeCertificate(account, hasMatured ? certificate.maturesOn : today, today, result, null, session, { "certificate.closeKey": key, "certificate.closeRequestHash": requestHash });
      const penaltyText = penaltyCents > 0 ? `, less an early withdrawal penalty of ${formatCents(penaltyCents)}` : "";
      await notificationService.notify(
        {
          memberId,
          kind: NotificationKind.CertificateClosed,
          title: "Certificate closed",
          body: `Your certificate ${accountService.maskedNumber(account)} is closed. ${formatCents(payoutCents)} went to your ${transferRules.nameOf(to)}, with ${formatCents(final.paidCents)} interest to date${penaltyText}.`,
          link: { type: NotificationLinkType.Account, id: account.publicId },
          journalId: payoutJournal ? String(payoutJournal) : (journalIds[journalIds.length - 1] ? String(journalIds[journalIds.length - 1]) : null),
        },
        session,
      );
      await this.audit(AuditAction.CertificateClosedEarly, account, by, session, sessionId, {
        interestCents: final.paidCents,
        notPaidMicros: final.notPaidMicros,
        penaltyCents,
        payoutCents,
        toAccountId: to.id,
        result,
      });
      const dto = answer(await this.toDto(account, session));
      await idempotencyService.store(this.scope(memberId), key, requestHash, dto, session);
      return dto;
    });
  }

  // Open certificates whose maturity date has come (D61), oldest first.
  public async dueMaturities(now: Date): Promise<string[]> {
    return accountService.dueCertificateMaturities(calendarDate.of(now));
  }

  // One maturity, once per term, in its own transaction from the state it
  // expects: renew, or pay out (D61). Key certificate-maturity:<id>:<term>.
  public async mature(id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const account = await accountService.findForJob(id, AccountType.Certificate, session);
      const today = calendarDate.of(clock.now());
      if (!account || account.status !== AccountStatus.Open || account.certificate!.maturesOn > today) return false;
      const certificate = account.certificate!;
      const maturesOn = certificate.maturesOn;
      let note: string | null = null;
      let to: AccountDocument | null = null;
      if (certificate.choice.action === CertificateAction.Move) {
        to = await accountService.findOwnOpenById(account.memberId!, certificate.choice.toAccountId!, session);
        if (!to || ![AccountType.Checking, AccountType.Savings].includes(to.type)) {
          to = null;
          note = "The account chosen for the money is no longer open, so the certificate renewed.";
        }
      }
      if (to) await this.payOut(account, to, today, session);
      else await this.renew(account, maturesOn, note, session);
      return true;
    });
  }

  // Open certificates whose 30-day notice is due and not sent for this
  // term (D61). A notice whose maturity has come isn't sent any more.
  public async dueNotices(now: Date): Promise<string[]> {
    const today = calendarDate.of(now);
    return accountService.dueCertificateNotices(today, calendarDate.addDays(today, config.certificates.noticeDays));
  }

  // One notice, once per term: key certificate-notice:<id>:<term> is the
  // term written into `noticedTerm` in the same transaction.
  public async notice(id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const account = await accountService.findForJob(id, AccountType.Certificate, session);
      const today = calendarDate.of(clock.now());
      if (!account || account.status !== AccountStatus.Open) return false;
      const certificate = account.certificate!;
      if (certificate.noticedTerm >= certificate.term || certificate.maturesOn <= today || certificateRules.noticeOn(certificate.maturesOn) > today) return false;
      await this.bump(account, { "certificate.noticedTerm": certificate.term }, session);
      const { rateBps, apyBps } = certificateRules.rateOn(today);
      const choice = await this.choiceText(account, session);
      const notificationId = await notificationService.notify(
        {
          memberId: String(account.memberId),
          kind: NotificationKind.CertificateMaturing,
          title: "Certificate matures soon",
          body: `Your certificate ${accountService.maskedNumber(account)} matures on ${formatLongDate(certificate.maturesOn)}. You chose to ${choice}. If it renewed today, the interest rate would be ${formatRate(rateBps)} (APY ${formatRate(apyBps)}). You can change your choice until the day before.`,
          link: { type: NotificationLinkType.Account, id: account.publicId },
          withEmail: true,
        },
        session,
      );
      await this.audit(AuditAction.CertificateNoticeSent, account, { type: AuditActorType.Job, id: JobName.CertificateNotice }, session, undefined, {
        key: `certificate-notice:${account.id}:${certificate.term}`,
        notificationId,
      });
      return true;
    });
  }

  // The certificate page (D60).
  public async details(memberId: string, publicId: string): Promise<ICertificateDto | null> {
    const account = await this.findOwn(memberId, publicId);
    return account ? this.toDto(account) : null;
  }

  // A closed certificate holds $0.00; one just opened holds what it opened
  // with, before the document read is updated.
  public async toDto(account: AccountDocument, session?: ClientSession, balanceCents?: number): Promise<ICertificateDto> {
    const certificate = account.certificate!;
    const today = calendarDate.of(clock.now());
    const isOpen = account.status === AccountStatus.Open;
    const toAccount = certificate.choice.toAccountId
      ? await accountService.findById(certificate.choice.toAccountId, session)
      : null;
    return {
      id: account.publicId!,
      maskedNumber: accountService.maskedNumber(account),
      status: account.status,
      balanceCents: balanceCents ?? (isOpen ? account.balanceCents : 0),
      openedOn: account.openedOn,
      term: certificate.term,
      startedOn: certificate.startedOn,
      maturesOn: certificate.maturesOn,
      daysLeft: isOpen ? certificateRules.daysLeft(certificate.maturesOn, today) : 0,
      rateBps: certificate.rateBps,
      apyBps: certificate.apyBps,
      startingBalanceCents: certificate.startingBalanceCents,
      graceEndsOn: certificate.graceEndsOn,
      isInGrace: isOpen && certificateRules.isInGrace(certificate, today),
      choice: {
        action: certificate.choice.action,
        toAccount: toAccount ? { id: toAccount.publicId!, type: toAccount.type, maskedNumber: accountService.maskedNumber(toAccount) } : null,
      },
      canChangeChoice: isOpen && certificateRules.canChangeChoice(certificate, today),
      closedOn: certificate.closedOn,
      terms: certificate.terms.map(({ term, startedOn, maturesOn, rateBps, apyBps, startingBalanceCents, endedOn, result, note }) => ({
        term,
        startedOn,
        maturesOn,
        rateBps,
        apyBps,
        startingBalanceCents,
        endedOn: endedOn ?? null,
        result: result ?? null,
        note: note ?? null,
      })),
      interest: await interestService.summary(account),
    };
  }

  // A repeat of an opening: the stored answer, or after 48 hours one built
  // from the certificate that kept the key (D39).
  private async earlierOpen(memberId: string, key: string, requestHash: string, answer: Answer, session: ClientSession): Promise<IStoredAnswer | null> {
    const stored = await idempotencyService.find(this.scope(memberId), key, session);
    if (stored) {
      if (stored.requestHash !== requestHash) throw this.keyUsed();
      return { status: stored.responseStatus, body: stored.responseBody };
    }
    const account = await accountService.findCertificateByOpenKey(memberId, key, session);
    if (!account) return null;
    if (account.certificate!.openRequestHash !== requestHash) throw this.keyUsed();
    return answer(await this.toDto(account, session));
  }

  private checkAmount(amountCents: number) {
    const { minOpenCents, maxOpenCents } = config.certificates;
    if (amountCents < minOpenCents) {
      throw new TransferRefused(TransferRefusal.UnderMinimum, 422, `A certificate opens with at least ${formatCents(minOpenCents)}. Nothing moved.`, { field: "amountCents", limitCents: minOpenCents });
    }
    if (amountCents > maxOpenCents) {
      throw new TransferRefused(TransferRefusal.OverTransferLimit, 422, `A certificate opens with at most ${formatCents(maxOpenCents)}. Nothing moved.`, { field: "amountCents", limitCents: maxOpenCents });
    }
  }

  // The member's own open checking or savings for "move", none for renew.
  private async choiceAccount(memberId: string, choice: IMaturityChoiceBody, session: ClientSession): Promise<AccountDocument | null> {
    if (choice.action === CertificateAction.Renew) {
      if (choice.toAccountId) throw new TransferRefused(TransferRefusal.InvalidRequest, 400, "A certificate that renews keeps its money: don't choose an account.", { field: "toAccountId" });
      return null;
    }
    if (!choice.toAccountId) throw new TransferRefused(TransferRefusal.InvalidRequest, 400, "Choose the account the money goes to at maturity.", { field: "toAccountId" });
    const [to] = await transferRules.ownAccounts(memberId, [choice.toAccountId], session, ["toAccountId"]);
    transferRules.checkOpen(to, "toAccountId");
    return to;
  }

  // The lowest free slot of 1 to 5. Two openings at once that take the same
  // slot can't both commit: the unique index sends one back to start over,
  // and it counts again (D60).
  private async freeSlot(memberId: string, session: ClientSession): Promise<number> {
    const taken = new Set(await accountService.certificateSlots(memberId, session));
    for (let slot = 1; slot <= config.certificates.maxOpen; slot += 1) if (!taken.has(slot)) return slot;
    throw new TransferRefused(TransferRefusal.TooManyCertificates, 422, `You can have up to ${config.certificates.maxOpen} open certificates. Nothing moved.`, {
      limitCents: config.certificates.maxOpen,
    });
  }

  private async findOwn(memberId: string, publicId: string, session?: ClientSession): Promise<AccountDocument | null> {
    return accountService.findCertificate(memberId, publicId, session);
  }

  private async closeFigures(account: AccountDocument, today: string): Promise<ICloseQuoteDto> {
    const certificate = account.certificate!;
    const hasMatured = today >= certificate.maturesOn;
    const final = await interestService.finalInterest(account, hasMatured ? certificate.maturesOn : today);
    const balanceCents = account.balanceCents + final.paidCents;
    const penaltyCents = hasMatured ? 0 : certificateRules.penaltyToday(certificate, today, balanceCents);
    return {
      interestCents: final.paidCents,
      penaltyCents,
      payoutCents: balanceCents - penaltyCents,
      isInGrace: certificateRules.isInGrace(certificate, today),
      graceEndsOn: certificate.graceEndsOn,
      hasMatured,
    };
  }

  // A new 12-month term from the maturity date, at that day's rate; the
  // money stays in and nothing is posted (D61).
  private async renew(account: AccountDocument, maturesOn: string, note: string | null, session: ClientSession) {
    const certificate = account.certificate!;
    const { rateBps, apyBps } = certificateRules.rateOn(maturesOn);
    const term = certificate.term + 1;
    // The end-of-day balance before the new term: interest posted on the
    // maturity day itself belongs to the old term's months.
    const startingBalanceCents = await dayBalances.on(account._id, calendarDate.addDays(maturesOn, -1), session);
    const nextMaturity = certificateRules.maturityOf(maturesOn);
    const graceEndsOn = certificateRules.graceEndOf(maturesOn);
    const terms = this.plainTerms(certificate).map((each) => (each.term === certificate.term ? { ...each, endedOn: maturesOn, result: CertificateTermResult.Renewed, note } : each));
    terms.push({ term, startedOn: maturesOn, maturesOn: nextMaturity, rateBps, apyBps, startingBalanceCents, endedOn: null, result: null, note: null });
    await this.bump(
      account,
      {
        "certificate.term": term,
        "certificate.startedOn": maturesOn,
        "certificate.maturesOn": nextMaturity,
        "certificate.rateBps": rateBps,
        "certificate.apyBps": apyBps,
        "certificate.startingBalanceCents": startingBalanceCents,
        "certificate.graceEndsOn": graceEndsOn,
        "certificate.terms": terms,
      },
      session,
    );
    const notificationId = await notificationService.notify(
      {
        memberId: String(account.memberId),
        kind: NotificationKind.CertificateRenewed,
        title: "Certificate renewed",
        body: `Your certificate ${accountService.maskedNumber(account)} renewed for 12 months at an interest rate of ${formatRate(rateBps)} (APY ${formatRate(apyBps)}). It now matures on ${formatLongDate(nextMaturity)}. Until ${formatLongDate(graceEndsOn)} you can close it with no penalty.${note ? ` ${note}` : ""}`,
        link: { type: NotificationLinkType.Account, id: account.publicId },
        withEmail: true,
      },
      session,
    );
    await this.audit(AuditAction.CertificateRenewed, account, JOB, session, undefined, { key: `certificate-maturity:${account.id}:${certificate.term}`, term, rateBps, startingBalanceCents, note, notificationId });
  }

  // The final interest, then the whole balance to the chosen account, and
  // the certificate closed at $0.00 (D61).
  private async payOut(account: AccountDocument, to: AccountDocument, today: string, session: ClientSession) {
    const certificate = account.certificate!;
    const final = await interestService.postFinalIn(account, certificate.maturesOn, today, JOB, session);
    const payoutCents = account.balanceCents + final.paidCents;
    let journalId: Types.ObjectId | null = null;
    if (payoutCents > 0) {
      journalId = await this.move(JournalType.CertificatePayout, PAYOUT_MEMO, `certificate-maturity:${account.id}:${certificate.term}`, account.id, to.id, payoutCents, JOB, session, {
        debit: `To ${transferRules.nameOf(to)}`,
        credit: `From certificate ${accountService.maskedNumber(account)}`,
      });
    }
    await this.closeCertificate(account, certificate.maturesOn, today, CertificateTermResult.PaidOut, null, session);
    await notificationService.notify(
      {
        memberId: String(account.memberId),
        kind: NotificationKind.CertificatePaidOut,
        title: "Certificate matured",
        body: `Your certificate ${accountService.maskedNumber(account)} matured. ${formatCents(payoutCents)}, with ${formatCents(final.paidCents)} final interest, went to your ${transferRules.nameOf(to)}, and the certificate is closed.`,
        link: { type: NotificationLinkType.Account, id: account.publicId },
        journalId: journalId ? String(journalId) : null,
        withEmail: true,
      },
      session,
    );
    await this.audit(AuditAction.CertificatePaidOut, account, JOB, session, undefined, {
      key: `certificate-maturity:${account.id}:${certificate.term}`,
      interestCents: final.paidCents,
      notPaidMicros: final.notPaidMicros,
      payoutCents,
      toAccountId: to.id,
    });
  }

  // One journal out of the certificate.
  private async move(
    type: JournalType,
    memo: string,
    idempotencyKey: string,
    fromId: string,
    toId: string,
    amountCents: number,
    by: IInitiator,
    session: ClientSession,
    text: { debit?: string; credit?: string },
  ): Promise<Types.ObjectId> {
    const { journal, replayed } = await ledgerService.post(
      {
        type,
        memo,
        initiator: by,
        idempotencyKey,
        relatedId: fromId,
        entries: [
          { accountId: fromId, side: EntrySide.Debit, amountCents, ...(text.debit && { description: text.debit }) },
          { accountId: toId, side: EntrySide.Credit, amountCents, ...(text.credit && { description: text.credit }) },
        ],
      },
      session,
    );
    if (replayed) throw new Error("A certificate's journal exists without its close");
    return journal._id;
  }

  // Closed at $0.00, the slot free again, the term's result written.
  private async closeCertificate(
    account: AccountDocument,
    endedOn: string,
    closedOn: string,
    result: CertificateTermResult,
    note: string | null,
    session: ClientSession,
    extra: Record<string, unknown> = {},
  ) {
    const certificate = account.certificate!;
    const terms = this.plainTerms(certificate).map((each) => (each.term === certificate.term ? { ...each, endedOn, result, note } : each));
    // A close, a maturity or a change committed first, or money is still
    // there: the whole transaction starts over and decides again.
    await accountService.changeCertificate(account, { "certificate.closedOn": closedOn, "certificate.terms": terms, ...extra }, true, session);
    Object.assign(certificate, { closedOn, terms, slot: null });
  }

  // Every change raises the revision, only from the one that was read: a
  // change, a close and a maturity at the same moment can't both win.
  private async bump(account: AccountDocument, set: Record<string, unknown>, session: ClientSession) {
    await accountService.changeCertificate(account, set, false, session);
  }

  // The terms as plain records: spreading a stored one would copy its
  // internals, not its fields.
  private plainTerms(certificate: ICertificate): ICertificateTerm[] {
    return certificate.terms.map(({ term, startedOn, maturesOn, rateBps, apyBps, startingBalanceCents, endedOn, result, note }) => ({
      term,
      startedOn,
      maturesOn,
      rateBps,
      apyBps,
      startingBalanceCents,
      endedOn,
      result,
      note,
    }));
  }

  private async choiceText(account: AccountDocument, session: ClientSession) {
    const { choice } = account.certificate!;
    if (choice.action === CertificateAction.Renew) return "renew it for another 12 months";
    const to = await accountService.findById(choice.toAccountId!, session);
    return to ? `move the money to your ${transferRules.nameOf(to)}` : "move the money to another account";
  }

  private async audit(action: AuditAction, account: AccountDocument, by: IInitiator, session: ClientSession, sessionId?: string, details: Record<string, unknown> = {}) {
    await auditService.record(
      {
        actor: { type: by.type, id: by.id ?? null, ...(by.type === AuditActorType.Member && { role: MEMBER_ROLE }) },
        action,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.Account, id: account.id },
        ...(sessionId && { sessionId }),
        details,
      },
      session,
    );
  }

  private keyUsed() {
    return new TransferRefused(TransferRefusal.KeyMismatch, 422, "This request was already used for something else. Nothing moved.");
  }

  private flat(body: IOpenCertificateBody) {
    return { fromAccountId: body.fromAccountId, amountCents: body.amountCents, action: body.maturity.action, toAccountId: body.maturity.toAccountId ?? null, termsAccepted: body.termsAccepted };
  }

  private scope(memberId: string) {
    return `member:${memberId}`;
  }
}

export const certificateService = new CertificateService();
