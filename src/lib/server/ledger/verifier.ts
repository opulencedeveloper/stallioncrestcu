import mongoose from "mongoose";
import Account from "../account/entity";
import { AccountKind, AccountType, GlCode, NormalSide } from "../account/enum";
import { IAccount } from "../account/interface";
import { AuditAction } from "../audit/enum";
import AuditLog from "../audit/entity";
import { auditService } from "../audit/service";
import Hold from "../hold/entity";
import { HoldStatus } from "../hold/enum";
import { certificateVerifier } from "../certificate/verifier";
import { checkDepositVerifier } from "../check-deposit/verifier";
import { staffHoldVerifier } from "../hold/verifier";
import { connectDB } from "../utils/db";
import { disputeVerifier } from "../dispute/verifier";
import { reversalVerifier } from "../reversal/verifier";
import { cashVerifier } from "../cash/verifier";
import { transferVerifier } from "../transfer/verifier";
import { Journal, LedgerEntry } from "./entity";
import { EntrySide, JournalType } from "./enum";
import { DaySeries, Move, monthVerifier } from "./month-verifier";

export interface LedgerReport {
  accounts: number;
  journals: number;
  entries: number;
  activeHolds: number;
  transfers: number;
  usageRecords: number;
  auditRecords: number;
  cards: number;
  moneyNotifications: number;
  certificates: number;
  checkDeposits: number;
  staffHolds: number;
  reversals: number;
  disputes: number;
  cashRequests: number;
  problems: string[];
  // Not mistakes: things that are waiting, such as a card issued at the
  // next sign-in.
  notes: string[];
}

interface Running {
  name: string;
  account: IAccount;
  version: number;
  balanceCents: number;
  lastDate: string | null;
}

// Journals whose every entry the later checks need, on any account.
const TRACKED = new Set([JournalType.Interest, JournalType.Fee, JournalType.CertificateOpen, JournalType.CertificatePenalty, JournalType.CertificatePayout, JournalType.CheckDeposit, JournalType.CheckCollection]);

// The rebuild check (architecture.md §4 rule 7): works every balance out
// again from the entries alone and compares. Reads only, from one moment in
// time, so money moving meanwhile can't look like a mistake.
class LedgerVerifier {
  public async run(): Promise<LedgerReport> {
    await connectDB();
    const problems: string[] = [];
    const session = await mongoose.startSession({ snapshot: true });
    try {
      const accounts = new Map<string, Running>();
      for await (const account of Account.find({}, null, { session }).select("+accountNumber").lean().cursor()) {
        accounts.set(String(account._id), { name: this.nameOf(account), account, version: 0, balanceCents: 0, lastDate: null });
      }
      const journals = new Map<string, { reference: string; type: JournalType; effectiveDate: string; relatedId: unknown; entryCount: number; entries: number; debits: bigint; credits: bigint }>();
      for await (const journal of Journal.find({}, { reference: 1, type: 1, effectiveDate: 1, relatedId: 1, entryCount: 1 }, { session }).lean().cursor()) {
        journals.set(String(journal._id), {
          reference: journal.reference,
          type: journal.type,
          effectiveDate: journal.effectiveDate,
          relatedId: journal.relatedId,
          entryCount: journal.entryCount,
          entries: 0,
          debits: BigInt(0),
          credits: BigInt(0),
        });
      }

      const series: DaySeries = new Map();
      const moves = new Map<string, Move[]>();
      let entries = 0;
      let trialBalance = BigInt(0);
      for await (const entry of LedgerEntry.find({}, null, { session }).sort({ accountId: 1, accountVersion: 1 }).lean().cursor()) {
        entries += 1;
        const journal = journals.get(String(entry.journalId));
        const running = accounts.get(String(entry.accountId));
        const where = `${running?.name ?? "an unknown account"}, version ${entry.accountVersion}`;
        if (!Number.isSafeInteger(entry.amountCents) || entry.amountCents <= 0) problems.push(`${where}: the amount is not whole cents above 0`);
        const cents = BigInt(Math.trunc(entry.amountCents));
        const isDebit = entry.side === EntrySide.Debit;
        trialBalance += isDebit ? cents : -cents;
        if (journal) {
          journal.entries += 1;
          if (isDebit) journal.debits += cents;
          else journal.credits += cents;
        } else {
          problems.push(`${where}: the entry has no journal`);
        }
        if (!running) {
          problems.push(`Journal ${journal?.reference ?? "unknown"}: an entry on an account that doesn't exist`);
          continue;
        }
        running.version += 1;
        if (entry.accountVersion !== running.version) {
          problems.push(`${running.name}: version gap, expected ${running.version} and found ${entry.accountVersion}`);
          running.version = entry.accountVersion;
        }
        const increases = (running.account.normalSide === NormalSide.Debit) === isDebit;
        running.balanceCents += increases ? entry.amountCents : -entry.amountCents;
        if (entry.balanceAfterCents !== running.balanceCents) {
          problems.push(`${where}: the running balance is ${entry.balanceAfterCents}, the entries add up to ${running.balanceCents}`);
        }
        // PAST_ACTIVITY_SIM alone takes its entries in any date order (owner,
        // 2026-12-25); its latest date is the latest of them.
        const anyOrder = running.account.glCode === GlCode.PastActivity;
        if (!anyOrder && running.lastDate && entry.effectiveDate < running.lastDate) problems.push(`${where}: dated ${entry.effectiveDate}, before the entry it follows`);
        running.lastDate = anyOrder && running.lastDate && running.lastDate > entry.effectiveDate ? running.lastDate : entry.effectiveDate;
        const accountId = String(entry.accountId);
        if (running.account.kind === AccountKind.Member) {
          const days = series.get(accountId) ?? [];
          days.push({ date: entry.effectiveDate, balanceCents: entry.balanceAfterCents });
          series.set(accountId, days);
        }
        if (journal && (TRACKED.has(journal.type) || running.account.glCode || running.account.type === AccountType.Certificate)) {
          const journalId = String(entry.journalId);
          moves.set(journalId, [...(moves.get(journalId) ?? []), { accountId, side: entry.side, amountCents: entry.amountCents }]);
        }
      }

      for (const journal of journals.values()) {
        const name = `Journal ${journal.reference}`;
        if (journal.entries < 2 || journal.entries !== journal.entryCount) problems.push(`${name}: ${journal.entries} entries, expected ${journal.entryCount}`);
        if (journal.debits !== journal.credits) problems.push(`${name}: debits ${journal.debits} and credits ${journal.credits} differ`);
      }
      if (trialBalance !== BigInt(0)) problems.push(`Trial balance: debits and credits differ by ${trialBalance}`);

      const holds = new Map<string, number>();
      let activeHolds = 0;
      for await (const hold of Hold.find({ status: HoldStatus.Active }, null, { session }).lean().cursor()) {
        activeHolds += 1;
        const id = String(hold.accountId);
        holds.set(id, (holds.get(id) ?? 0) + hold.amountCents);
        if (!accounts.has(id)) problems.push("A hold on an account that doesn't exist");
      }
      for (const [id, { name, account, version, balanceCents, lastDate }] of accounts) {
        if (account.balanceCents !== balanceCents) problems.push(`${name}: the balance is ${account.balanceCents}, the entries add up to ${balanceCents}`);
        if (account.version !== version) problems.push(`${name}: the version is ${account.version}, the last entry is ${version}`);
        if (account.lastEffectiveDate !== lastDate) problems.push(`${name}: the latest date is ${account.lastEffectiveDate}, the last entry is ${lastDate}`);
        const held = holds.get(id) ?? 0;
        if (account.holdsCents !== held) problems.push(`${name}: holds are ${account.holdsCents}, the active holds add up to ${held}`);
        if (account.kind === AccountKind.Member && account.balanceCents - account.holdsCents < 0) problems.push(`${name}: less than nothing is available`);
      }

      const audited = new Set<string>();
      for await (const record of AuditLog.find({ action: AuditAction.JournalPosted }, { target: 1 }, { session }).lean().cursor()) {
        if (record.target) audited.add(record.target.id);
      }
      for (const [id, journal] of journals) if (!audited.has(id)) problems.push(`Journal ${journal.reference}: no audit record`);

      const deposits = await checkDepositVerifier.run(accounts, journals, moves, session);
      problems.push(...deposits.problems);

      const { problems: transferProblems, transfers, usageRecords } = await transferVerifier.run(accounts, journals, session, deposits);
      problems.push(...transferProblems);

      const certificates = await certificateVerifier.run(accounts, journals, moves, series, session);
      problems.push(...certificates.problems);

      const staff = await staffHoldVerifier.run(accounts, session);
      problems.push(...staff.problems);

      const reversal = await reversalVerifier.run(accounts, session);
      problems.push(...reversal.problems);

      const dispute = await disputeVerifier.run(accounts, journals, session);
      problems.push(...dispute.problems);

      const cash = await cashVerifier.run(accounts, session);
      problems.push(...cash.problems);

      // FEE_INCOME holds the fees charged and the penalties, less the fees
      // reversed (D75).
      const month = await monthVerifier.run(accounts, journals, moves, series, session, certificates.penaltyCents - reversal.reversedFeeCents);
      problems.push(...month.problems);

      const auditRecords = await AuditLog.countDocuments({}, { session });
      const brokenAt = await auditService.verifyChain(session);
      if (brokenAt !== null) problems.push(`Audit chain: broken at record ${brokenAt}`);

      return { accounts: accounts.size, journals: journals.size, entries, activeHolds, transfers, usageRecords, auditRecords, cards: month.cards, moneyNotifications: month.moneyNotifications, certificates: certificates.certificates, checkDeposits: deposits.deposits, staffHolds: staff.staffHolds, reversals: reversal.reversals, disputes: dispute.disputes, cashRequests: cash.cashRequests, problems, notes: [...month.notes, ...deposits.notes] };
    } finally {
      await session.endSession();
    }
  }

  // Never the full number: the masked one, or the internal account's code.
  private nameOf(account: IAccount) {
    return account.glCode ? `Internal account ${account.glCode}` : `Account ••••${account.accountNumber?.slice(-4)} (${account.type})`;
  }
}

export const ledgerVerifier = new LedgerVerifier();
