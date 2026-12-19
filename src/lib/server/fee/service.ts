import mongoose, { ClientSession, Types } from "mongoose";
import Account from "../account/entity";
import { AccountKind, AccountStatus, AccountType, GlCode } from "../account/enum";
import { AccountDocument } from "../account/interface";
import { accountService } from "../account/service";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import { clock } from "../clock/service";
import config from "../config";
import { JobName } from "../job/enum";
import { dayBalances } from "../ledger/day-balances";
import { EntrySide, JournalType, LedgerErrorCode } from "../ledger/enum";
import { LedgerError, onDuplicateRetry } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import { NotificationKind, NotificationLinkType } from "../notification/enum";
import { notificationService } from "../notification/service";
import { calendarDate } from "../utils/calendar-date";
import { formatCents } from "../../../utils/money";
import FeeDecision from "./entity";
import { FeeResult } from "./enum";
import { IStatementFeeDto } from "./interface";
import { feeRules } from "./rules";

const BY = { type: AuditActorType.Job, id: JobName.MonthlyFee };
const checkingFilter = { kind: AccountKind.Member, type: AccountType.Checking };

// The checking monthly fee (D58): the job `monthly-fee`. One decision per
// account and month, in its own transaction with the day close (D59), the
// journal when charged, the audit record and, when charged, the
// notification.
class FeeService {
  // Checking accounts with a finished month not decided yet.
  public async due(now: Date): Promise<string[]> {
    const thisMonth = calendarDate.monthOf(calendarDate.of(now));
    const accounts = await Account.find({ ...checkingFilter, openedOn: mongoose.trusted({ $lt: calendarDate.firstDay(thisMonth) }) }, { _id: 1 }).sort({ _id: 1 }).lean();
    const due: string[] = [];
    for (const { _id } of accounts) {
      const last = await FeeDecision.findOne({ accountId: _id }, { month: 1 }).sort({ month: -1 }).lean();
      if (!last || calendarDate.nextMonth(last.month) < thisMonth) due.push(String(_id));
    }
    return due;
  }

  // Each missed month once, in order, each dated the day it is decided.
  public async run(id: string): Promise<boolean> {
    let didSomething = false;
    while (await this.decideMonth(id)) didSomething = true;
    return didSomething;
  }

  private async decideMonth(id: string): Promise<boolean> {
    return ledgerService.transaction(async (session) => {
      const account = await Account.findOne({ _id: id, ...checkingFilter }, null, { session }).select("+accountNumber");
      const today = calendarDate.of(clock.now());
      if (!account) return false;
      const last = await FeeDecision.findOne({ accountId: account._id }, null, { session }).sort({ month: -1 }).lean();
      const month = last ? calendarDate.nextMonth(last.month) : calendarDate.monthOf(account.openedOn);
      if (month >= calendarDate.monthOf(today)) return false;
      const isOpeningMonth = month === calendarDate.monthOf(account.openedOn);
      const days = calendarDate.daysInMonth(month);
      let balanceSumCents = 0;
      if (!isOpeningMonth) {
        // The month's end-of-day balances are read: no posting dated in it
        // can commit after this (D59).
        await this.close(account, calendarDate.lastDay(month), session);
        const balances = await dayBalances.between(account._id, calendarDate.firstDay(month), calendarDate.lastDay(month), session);
        balanceSumCents = balances.reduce((sum, day) => sum + day.balanceCents, 0);
      }
      const availableCents = account.balanceCents - account.holdsCents;
      const result = feeRules.decide({ isOpeningMonth, isOpen: account.status === AccountStatus.Open, balanceSumCents, days, availableCents });
      const feeCents = result === FeeResult.Charged ? config.fees.monthlyCents : 0;
      const journalId = feeCents ? await this.charge(account, month, session) : null;
      const averageCents = isOpeningMonth ? 0 : Math.floor(balanceSumCents / days);
      const [decision] = await onDuplicateRetry("This month was decided at the same moment", () =>
        FeeDecision.create(
          [{ accountId: account._id, memberId: account.memberId, month, result, days, balanceSumCents, averageCents, availableCents, feeCents, journalId, decidedOn: today, createdAt: new Date() }],
          { session },
        ),
      );
      await auditService.record(
        {
          actor: BY,
          action: AuditAction.FeeDecided,
          outcome: AuditOutcome.Success,
          target: { type: AuditTargetType.Account, id: account.id },
          reason: result,
          details: { month, result, feeCents, averageCents, decision: String(decision._id) },
        },
        session,
      );
      return true;
    });
  }

  // closedThrough only moves forward, and only from what was read.
  private async close(account: AccountDocument, through: string, session: ClientSession) {
    if (account.closedThrough && account.closedThrough >= through) return;
    const { modifiedCount } = await Account.updateOne({ _id: account._id, closedThrough: account.closedThrough ?? null }, { $set: { closedThrough: through } }, { session });
    if (modifiedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The account's day close moved at the same moment");
  }

  // The ledger checks the available balance again inside its update: a
  // transfer taking the same money at once makes one of the two start over,
  // and this one then decides "not enough available".
  private async charge(account: AccountDocument, month: string, session: ClientSession): Promise<Types.ObjectId> {
    const description = `Monthly service fee for ${calendarDate.monthName(month)}`;
    const { journal, replayed } = await ledgerService.post(
      {
        type: JournalType.Fee,
        memo: "Monthly service fee",
        initiator: BY,
        idempotencyKey: `fee:monthly:${account.id}:${month}`,
        entries: [
          { accountId: account.id, side: EntrySide.Debit, amountCents: config.fees.monthlyCents, description },
          { accountId: await accountService.internalId(GlCode.FeeIncome, session), side: EntrySide.Credit, amountCents: config.fees.monthlyCents },
        ],
      },
      session,
    );
    if (replayed) throw new Error("This month's fee was charged without its decision");
    await notificationService.notify(
      {
        memberId: String(account.memberId),
        kind: NotificationKind.FeeCharged,
        title: "Monthly service fee charged",
        body: `A monthly service fee of ${formatCents(config.fees.monthlyCents)} for ${calendarDate.monthName(month)} was charged to your checking ${accountService.maskedNumber(account)}. It isn't charged in a month when the average daily balance is $500.00 or more.`,
        link: { type: NotificationLinkType.Statement, id: `${account.publicId}/${month}` },
        journalId: String(journal._id),
      },
      session,
    );
    return journal._id;
  }

  public async forStatement(account: AccountDocument, month: string): Promise<IStatementFeeDto | null> {
    const decision = await FeeDecision.findOne({ accountId: account._id, month }).lean();
    return decision ? { result: decision.result, feeCents: decision.feeCents, averageCents: decision.averageCents, decidedOn: decision.decidedOn } : null;
  }
}

export const feeService = new FeeService();
