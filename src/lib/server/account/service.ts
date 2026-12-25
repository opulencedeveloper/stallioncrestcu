import mongoose, { ClientSession, Types } from "mongoose";
import { AuditAction, AuditActorType, AuditOutcome, AuditTargetType } from "../audit/enum";
import { auditService } from "../audit/service";
import config from "../config";
import { cardService } from "../card/service";
import { LedgerEntry } from "../ledger/entity";
import { EntrySide, JournalType, LedgerErrorCode } from "../ledger/enum";
import { LedgerError } from "../ledger/error";
import { ledgerService } from "../ledger/service";
import { calendarDate } from "../utils/calendar-date";
import { randomCode } from "../utils/random-code";
import Account from "./entity";
import { AccountKind, AccountStatus, AccountType, GlCode, NormalSide } from "./enum";
import { AccountDocument, ICertificate, InterestAccountType, MemberAccountType, OpeningDeposits } from "./interface";

const DUPLICATE_KEY = 11000;
const MASK = "••••";
const OPENING_MEMO = "Opening deposit";
const MEMBER_TYPES: MemberAccountType[] = [AccountType.Checking, AccountType.Savings];
const SYSTEM = { type: AuditActorType.System };

// Accounts a Manager is adding past activity to wait for the jobs until
// they finish (owner, 2026-12-25).
const NOT_BUILDING = { buildingHistory: mongoose.trusted({ $ne: true }) };

class AccountService {
  // Checking, savings and both opening deposits, once per member (D34). A
  // deposit of $0.00 posts nothing: the account simply opens empty.
  // False when the member already has accounts: then nothing changes.
  // `openedOn` is for test history only; everyone else opens today.
  public async open(memberId: string, deposits: OpeningDeposits, session: ClientSession, openedOn?: string): Promise<boolean> {
    if (await Account.exists({ memberId }).session(session)) return false;
    const accounts: AccountDocument[] = [];
    for (const type of MEMBER_TYPES) accounts.push(await this.create(memberId, type, openedOn ?? calendarDate.today(), session));
    // Its debit card, in the same transaction (D56).
    await cardService.issue(memberId, accounts[0]._id, session);
    await auditService.record(
      {
        actor: SYSTEM,
        action: AuditAction.AccountsOpened,
        outcome: AuditOutcome.Success,
        target: { type: AuditTargetType.Member, id: memberId },
        details: { accountIds: accounts.map((account) => account.id) },
      },
      session,
    );
    for (const account of accounts) {
      const type = account.type as MemberAccountType;
      if (deposits[type] > 0) await this.deposit(account.id, deposits[type], `opening:${memberId}:${type}`, session, openedOn);
    }
    return true;
  }

  // At a completed sign-in: members verified before accounts existed. The
  // first look costs one indexed read and is right for almost everyone.
  public async openIfMissing(memberId: string): Promise<boolean> {
    if (await Account.exists({ memberId })) return false;
    return ledgerService.transaction((session) => this.open(memberId, config.accounts.openingDeposits.member, session));
  }

  // Seed only: a seeded member ends with the seeded opening deposits,
  // whether the seed or a sign-in opened the accounts. A difference is one
  // more "Opening deposit", so nothing posted is ever changed (D34).
  public async openSeeded(memberId: string, session: ClientSession): Promise<void> {
    const deposits = config.accounts.openingDeposits.seed;
    if (await this.open(memberId, deposits, session)) return;
    for (const account of await this.listForMember(memberId, session)) {
      if (!MEMBER_TYPES.includes(account.type as MemberAccountType)) continue;
      const type = account.type as MemberAccountType;
      const missingCents = deposits[type] - (await this.openingDepositedCents(account, session));
      if (missingCents > 0) await this.deposit(account.id, missingCents, `opening-seed:${memberId}:${type}`, session);
    }
  }

  public async listForMember(memberId: string, session?: ClientSession): Promise<AccountDocument[]> {
    // Checking, savings, then certificates oldest first (D60).
    const accounts = await Account.find({ memberId, kind: AccountKind.Member }, null, { session }).select("+accountNumber").sort({ _id: 1 });
    const order = (account: AccountDocument) => [AccountType.Checking, AccountType.Savings, AccountType.Certificate].indexOf(account.type);
    return accounts.sort((a, b) => order(a) - order(b));
  }

  // Scoped to the member: anyone else's account, an internal one and one
  // that doesn't exist are all simply not found (SEC-009).
  public async findForMember(memberId: string, publicId: string): Promise<AccountDocument | null> {
    return Account.findOne({ publicId, memberId, kind: AccountKind.Member }).select("+accountNumber");
  }

  // Where money from another member arrives: an open checking account.
  // Asked the same way for someone who doesn't exist.
  public async findOpenChecking(memberId: string, session?: ClientSession): Promise<AccountDocument | null> {
    return Account.findOne({ memberId, kind: AccountKind.Member, type: AccountType.Checking, status: AccountStatus.Open }, null, { session }).select("+accountNumber");
  }

  // The member's checking account whatever its status: the account a card
  // belongs to (D56).
  public async findChecking(memberId: string | Types.ObjectId, session?: ClientSession): Promise<{ _id: Types.ObjectId } | null> {
    return Account.findOne({ memberId, kind: AccountKind.Member, type: AccountType.Checking }, { _id: 1 }, { session }).lean();
  }

  // For the month jobs (D57, D58): accounts of a type opened before a date,
  // in id order.
  public async idsOpenedBefore(type: MemberAccountType | InterestAccountType, date: string): Promise<string[]> {
    const open = type === AccountType.Certificate ? { status: AccountStatus.Open } : {};
    const found = await Account.find({ kind: AccountKind.Member, type, ...open, ...NOT_BUILDING, openedOn: mongoose.trusted({ $lt: date }) }, { _id: 1 }).sort({ _id: 1 }).lean();
    return found.map(({ _id }) => String(_id));
  }

  // For the accrual (D57): accounts of a type whose day close is before a
  // date, or that have none yet, in id order.
  public async idsClosedBefore(type: MemberAccountType | InterestAccountType, date: string): Promise<string[]> {
    // A closed certificate has nothing left to accrue (D62).
    const open = type === AccountType.Certificate ? { status: AccountStatus.Open } : {};
    const found = await Account.find({ kind: AccountKind.Member, type, ...open, ...NOT_BUILDING, $or: [{ closedThrough: null }, { closedThrough: mongoose.trusted({ $lt: date }) }] }, { _id: 1 })
      .sort({ _id: 1 })
      .lean();
    return found.map(({ _id }) => String(_id));
  }

  // One member account of a type, inside a job's transaction.
  public async findForJob(id: string, type: MemberAccountType | InterestAccountType | InterestAccountType[], session: ClientSession): Promise<AccountDocument | null> {
    const types = Array.isArray(type) ? mongoose.trusted({ $in: type }) : type;
    // Read in the job's transaction: a Manager starting past activity at
    // the same moment writes this document too, so one of the two starts
    // over (owner, 2026-12-25).
    return Account.findOne({ _id: id, kind: AccountKind.Member, type: types, ...NOT_BUILDING }, null, { session }).select("+accountNumber");
  }

  // The day close (D59), the only place it is written: a job that has read
  // an account's end-of-day balance up to `through` moves `closedThrough`
  // there in the same transaction. It only moves forward, and only from what
  // the job read: if it moved meanwhile, the whole transaction starts over.
  // Every posting requires its date to be after it (ledgerService), and
  // both write this document, so one of two racing transactions aborts.
  public async closeDay(account: Pick<AccountDocument, "_id" | "closedThrough">, through: string, session: ClientSession): Promise<void> {
    if (account.closedThrough && account.closedThrough >= through) return;
    const { modifiedCount } = await Account.updateOne({ _id: account._id, closedThrough: account.closedThrough ?? null }, { $set: { closedThrough: through } }, { session });
    if (modifiedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The account's day close moved at the same moment");
    account.closedThrough = through;
  }

  // Past activity (owner, 2026-12-25): the jobs leave the account alone
  // from its first past entry, and an entry before the opening moves the
  // opening back. Only from the version and day close that were read: a
  // job closing a day at the same moment writes this document too, so one
  // of the two starts over.
  public async startHistory(account: Pick<AccountDocument, "_id" | "version" | "closedThrough" | "openedOn">, date: string, session: ClientSession): Promise<void> {
    const moved = await Account.updateOne(
      { _id: account._id, version: account.version, closedThrough: account.closedThrough ?? null },
      { $set: { buildingHistory: true, ...(date < account.openedOn && { openedOn: date }) } },
      { session },
    );
    if (moved.matchedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The account changed during this posting");
  }

  // The Manager is done: the jobs take the account back.
  public async finishHistory(accountId: Types.ObjectId, session: ClientSession): Promise<void> {
    const done = await Account.updateOne({ _id: accountId, buildingHistory: true }, { $set: { buildingHistory: false } }, { session });
    if (done.modifiedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The account changed at the same moment");
  }

  // Any account by its id, with its number (for a name or a masked number).
  public async findById(id: string | Types.ObjectId, session?: ClientSession): Promise<AccountDocument | null> {
    return Account.findById(id, null, { session }).select("+accountNumber");
  }

  // A member's own open account by its id (a certificate's "move" choice).
  public async findOwnOpenById(memberId: string | Types.ObjectId, id: string | Types.ObjectId, session: ClientSession): Promise<AccountDocument | null> {
    return Account.findOne({ _id: id, memberId, kind: AccountKind.Member, status: AccountStatus.Open }, null, { session }).select("+accountNumber");
  }

  // Certificates (D60, D61). The certificate service decides; the accounts
  // collection is read and written here only.
  public async findCertificate(memberId: string, publicId: string, session?: ClientSession): Promise<AccountDocument | null> {
    return Account.findOne({ publicId, memberId, kind: AccountKind.Member, type: AccountType.Certificate }, null, { session }).select("+accountNumber");
  }

  public async findCertificateByOpenKey(memberId: string, key: string, session: ClientSession): Promise<AccountDocument | null> {
    return Account.findOne({ memberId, "certificate.openKey": key }, null, { session }).select("+accountNumber");
  }

  // The slots of the member's open certificates (1 to 5).
  public async certificateSlots(memberId: string, session?: ClientSession): Promise<number[]> {
    const open = await Account.find({ memberId, kind: AccountKind.Member, type: AccountType.Certificate, status: AccountStatus.Open }, { "certificate.slot": 1 }, { session }).lean();
    return open.map((account) => account.certificate?.slot ?? 0);
  }

  // Open certificates whose maturity date has come, oldest first.
  public async dueCertificateMaturities(today: string): Promise<string[]> {
    const found = await Account.find({ type: AccountType.Certificate, status: AccountStatus.Open, "certificate.maturesOn": mongoose.trusted({ $lte: today }) }, { _id: 1 }).sort({ _id: 1 }).lean();
    return found.map(({ _id }) => String(_id));
  }

  // Open certificates maturing in (today, lastDay] whose notice for this
  // term isn't sent.
  public async dueCertificateNotices(today: string, lastDay: string): Promise<string[]> {
    const found = await Account.find(
      {
        type: AccountType.Certificate,
        status: AccountStatus.Open,
        "certificate.maturesOn": mongoose.trusted({ $gt: today, $lte: lastDay }),
        $expr: mongoose.trusted({ $lt: ["$certificate.noticedTerm", "$certificate.term"] }),
      },
      { _id: 1 },
    )
      .sort({ _id: 1 })
      .lean();
    return found.map(({ _id }) => String(_id));
  }

  // A change to an open certificate, only from the revision that was read,
  // raising it: a change, a close and a maturity at the same moment can't
  // both win. `closing` also asks for $0.00, closes it and frees its slot.
  public async changeCertificate(account: AccountDocument, set: Record<string, unknown>, closing: boolean, session: ClientSession): Promise<void> {
    const certificate = account.certificate!;
    const filter = { _id: account._id, status: AccountStatus.Open, "certificate.revision": certificate.revision, ...(closing ? { balanceCents: 0 } : {}) };
    const update = closing
      ? { $set: { ...set, status: AccountStatus.Closed }, $unset: { "certificate.slot": "" }, $inc: { "certificate.revision": 1 } }
      : { $set: set, $inc: { "certificate.revision": 1 } };
    const { modifiedCount } = await Account.updateOne(filter, update, { session });
    if (modifiedCount !== 1) throw new LedgerError(LedgerErrorCode.VersionConflict, "The certificate changed at the same moment");
    certificate.revision += 1;
    if (closing) account.status = AccountStatus.Closed;
  }

  public async isOpen(id: string, session: ClientSession): Promise<boolean> {
    return Boolean(await Account.exists({ _id: id, status: AccountStatus.Open }).session(session));
  }

  // One of the credit union's own accounts (architecture.md §4).
  public async internalId(glCode: GlCode, session: ClientSession): Promise<string> {
    const account = await Account.exists({ glCode }).session(session);
    if (!account) throw new LedgerError(LedgerErrorCode.AccountNotFound, `The internal account ${glCode} doesn't exist`);
    return String(account._id);
  }

  // The member's own switch on their checking account. Null when there is
  // no such account; setting what is already set changes nothing.
  public async setOverdraftProtection(memberId: string, publicId: string, enabled: boolean, sessionId: string): Promise<AccountDocument | null> {
    return ledgerService.transaction(async (session) => {
      const before = await Account.findOneAndUpdate(
        { publicId, memberId, kind: AccountKind.Member, type: AccountType.Checking },
        { $set: { overdraftProtection: enabled } },
        { session, returnDocument: "before" },
      ).select("+accountNumber");
      if (!before) return null;
      if (Boolean(before.overdraftProtection) !== enabled) {
        await auditService.record(
          {
            actor: { type: AuditActorType.Member, id: memberId },
            action: enabled ? AuditAction.OverdraftProtectionOn : AuditAction.OverdraftProtectionOff,
            outcome: AuditOutcome.Success,
            target: { type: AuditTargetType.Account, id: before.id },
            sessionId,
          },
          session,
        );
      }
      before.overdraftProtection = enabled;
      return before;
    });
  }

  public lastFour(account: { accountNumber?: string }) {
    if (!account.accountNumber) throw new Error("The account number was not loaded");
    return account.accountNumber.slice(-4);
  }

  public maskedNumber(account: { accountNumber?: string }) {
    return `${MASK}${this.lastFour(account)}`;
  }

  // "SC" + 9 random digits + a Luhn check digit (D4).
  public generateNumber() {
    const digits = randomCode("0123456789", config.accounts.numberDigits - 1);
    return `${config.accounts.numberPrefix}${digits}${this.checkDigit(digits)}`;
  }

  public isValidNumber(accountNumber: string) {
    const digits = new RegExp(`^${config.accounts.numberPrefix}(\\d{${config.accounts.numberDigits}})$`).exec(accountNumber)?.[1];
    return digits !== undefined && this.checkDigit(digits.slice(0, -1)) === digits.slice(-1);
  }

  private checkDigit(digits: string) {
    const sum = [...digits].reverse().reduce((total, digit, index) => {
      const value = Number(digit) * (index % 2 === 0 ? 2 : 1);
      return total + (value > 9 ? value - 9 : value);
    }, 0);
    return String((10 - (sum % 10)) % 10);
  }

  // A share certificate (D60), inside its opening transaction. A slot or a
  // number taken at the same moment starts the whole transaction over.
  public async createCertificate(memberId: string, certificate: ICertificate, openedOn: string, session: ClientSession): Promise<AccountDocument> {
    try {
      const [account] = await Account.create(
        [
          {
            kind: AccountKind.Member,
            type: AccountType.Certificate,
            normalSide: NormalSide.Credit,
            memberId,
            accountNumber: this.generateNumber(),
            publicId: randomCode(config.accounts.publicIdAlphabet, config.accounts.publicIdLength),
            openedOn,
            interestRateBps: certificate.rateBps,
            certificate,
          },
        ],
        { session },
      );
      return account;
    } catch (error) {
      if ((error as { code?: number }).code === DUPLICATE_KEY) {
        throw new LedgerError(LedgerErrorCode.VersionConflict, "A certificate with this slot, key or number was created first");
      }
      throw error;
    }
  }

  private async create(memberId: string, type: MemberAccountType, openedOn: string, session: ClientSession) {
    try {
      const [account] = await Account.create(
        [
          {
            kind: AccountKind.Member,
            type,
            normalSide: NormalSide.Credit,
            memberId,
            accountNumber: this.generateNumber(),
            publicId: randomCode(config.accounts.publicIdAlphabet, config.accounts.publicIdLength),
            openedOn,
            ...(type === AccountType.Savings && { interestRateBps: config.accounts.savingsInterestRateBps }),
          },
        ],
        { session },
      );
      return account;
    } catch (error) {
      // A number that exists already, or the member's accounts were opened
      // a moment ago. Either way the transaction runs again: with a new
      // number, or finding the accounts.
      if ((error as { code?: number }).code === DUPLICATE_KEY) {
        throw new LedgerError(LedgerErrorCode.VersionConflict, "An account with this number or type was created first");
      }
      throw error;
    }
  }

  private async deposit(accountId: string, amountCents: number, idempotencyKey: string, session: ClientSession, effectiveDate?: string) {
    const fundingId = await this.internalId(GlCode.DemoFunding, session);
    await ledgerService.post(
      {
        type: JournalType.OpeningDeposit,
        memo: OPENING_MEMO,
        initiator: SYSTEM,
        idempotencyKey,
        effectiveDate,
        entries: [
          { accountId: fundingId, side: EntrySide.Debit, amountCents },
          { accountId, side: EntrySide.Credit, amountCents },
        ],
      },
      session,
    );
  }

  private async openingDepositedCents(account: AccountDocument, session: ClientSession) {
    const [sum] = await LedgerEntry.aggregate<{ cents: number }>([
      { $match: { accountId: account._id, side: EntrySide.Credit } },
      { $lookup: { from: "journals", localField: "journalId", foreignField: "_id", as: "journal" } },
      { $match: { "journal.type": JournalType.OpeningDeposit } },
      { $group: { _id: null, cents: { $sum: "$amountCents" } } },
    ]).session(session);
    return sum?.cents ?? 0;
  }
}

export const accountService = new AccountService();
