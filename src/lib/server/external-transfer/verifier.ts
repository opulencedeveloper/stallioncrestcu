import mongoose, { ClientSession } from "mongoose";
import { AccountType, GlCode } from "../account/enum";
import Hold from "../hold/entity";
import { HoldReason, HoldStatus } from "../hold/enum";
import { IHold } from "../hold/interface";
import { JournalType } from "../ledger/enum";
import LinkedAccount from "../linked-account/entity";
import Payee from "../payee/entity";
import { TransferKind, TransferStatus } from "../transfer/enum";
import { VerifiedAccount } from "../transfer/verifier";
import { calendarDate } from "../utils/calendar-date";
import { ISteppedTransfer } from "./interface";
import { externalTransferRules } from "./rules";

const { Pending, Processing, Posted, Returned, Cancelled, Failed } = TransferStatus;
// Every way a transfer can go, as far as it got.
const PATHS = [[Pending], [Pending, Cancelled], [Pending, Failed], [Pending, Processing], [Pending, Processing, Posted], [Pending, Processing, Posted, Returned]].map(String);

export interface ExpectedJournal {
  type: JournalType;
  debit: string;
  credit: string;
  date: string;
}

// What differs between the two kinds that go through steps (D50, D53).
const KINDS = {
  ach: { clearing: GlCode.AchClearing, hold: HoldReason.AchPending, out: JournalType.AchOut, settlement: JournalType.AchSettlement, returned: JournalType.AchReturn, audit: "transfer.external" },
  billpay: { clearing: GlCode.BillpayClearing, hold: HoldReason.BillpayPending, out: JournalType.Billpay, settlement: JournalType.BillpaySettlement, returned: JournalType.BillpayReturn, audit: "transfer.billpay" },
  // Abroad (owner, 2026-12-25): the journals and hold of money sent to
  // another bank, with audit records of its own.
  international: { clearing: GlCode.AchClearing, hold: HoldReason.AchPending, out: JournalType.AchOut, settlement: JournalType.AchSettlement, returned: JournalType.AchReturn, audit: "transfer.international" },
};

// The part of ledger:verify about transfers with other banks and bill
// payments (D50, D53): every one has exactly the journals and the hold its
// state asks for, and what is between the banks is exactly what is on its
// way. Reads only.
export class ExternalTransferCheck {
  private readonly holds = new Map<string, IHold>();
  // Linked accounts and payees, each with how often it was used.
  private readonly links = new Map<string, { memberId: string; uses: number }>();
  private readonly payees = new Map<string, { memberId: string; uses: number }>();
  private readonly uses = new Map<string, number>();
  private readonly gl: Record<string, { id: string; balanceCents: number }> = {};
  private readonly expectedClearing: Record<string, number> = { [GlCode.AchClearing]: 0, [GlCode.BillpayClearing]: 0 };
  private expectedOutside = 0;

  constructor(
    private readonly accounts: Map<string, VerifiedAccount>,
    private readonly audited: Set<string>,
    private readonly problems: string[],
  ) {}

  public async load(session: ClientSession) {
    const reasons = [HoldReason.AchPending, HoldReason.BillpayPending];
    for await (const hold of Hold.find({ reason: mongoose.trusted({ $in: reasons }) }, null, { session }).lean().cursor()) this.holds.set(String(hold._id), hold);
    for await (const { _id, memberId, uses } of LinkedAccount.find({}, null, { session }).lean().cursor()) this.links.set(String(_id), { memberId: String(memberId), uses });
    for await (const { _id, memberId, uses } of Payee.find({}, null, { session }).lean().cursor()) this.payees.set(String(_id), { memberId: String(memberId), uses });
    for (const [id, { account }] of this.accounts) if (account.glCode) this.gl[account.glCode] = { id, balanceCents: account.balanceCents };
    return this;
  }

  // Checks everything but the journals, and says which ones it must have.
  public check(transfer: ISteppedTransfer): ExpectedJournal[] {
    const { status, amountCents, history, createdAt } = transfer;
    const name = `Transfer ${transfer.reference}`;
    const say = (text: string) => this.problems.push(`${name}: ${text}`);
    const isOut = externalTransferRules.isOutgoing(transfer);
    const kind = this.kindOf(transfer);
    const [accountId, other] = isOut ? [transfer.fromAccountId, transfer.toAccountId] : [transfer.toAccountId, transfer.fromAccountId];
    const account = this.accounts.get(String(accountId))?.account;
    if (!accountId || String(account?.memberId) !== String(transfer.memberId)) say("the account here isn't the member's");
    if (externalTransferRules.isBillPay(transfer) && account && account.type !== AccountType.Checking) say("pays a bill from an account that isn't checking");
    if (other) say("names a second account here");

    const path = history.map((step) => step.status);
    if (!PATHS.includes(String(path))) say(`went through ${path.join(", ") || "nothing"}`);
    if (path[path.length - 1] !== status) say(`is ${status}, but its last step is ${path[path.length - 1]}`);
    if (history.some(({ at }, index) => index > 0 && at < history[index - 1].at)) say("its steps are out of order");
    for (const reached of path) if (!this.audited.has(`${kind.audit}.${reached} ${transfer._id}`)) say(`no audit record for ${reached}`);

    const { availableOn, ...dates } = externalTransferRules.datesFor(createdAt);
    if (transfer.effectiveDate !== calendarDate.of(createdAt)) say(`dated ${transfer.effectiveDate}, submitted on ${calendarDate.of(createdAt)}`);
    for (const key of ["businessDate", "settlesOn", "returnsOn"] as const) if (transfer[key] !== dates[key]) say(`its ${key} is ${transfer[key]}, expected ${dates[key]}`);
    const wantsAvailableOn = transfer.kind === TransferKind.ExternalIn ? availableOn : undefined;
    if ((transfer.availableOn ?? undefined) !== wantsAvailableOn) say(`its availableOn is ${transfer.availableOn}, expected ${wantsAvailableOn}`);

    const isOver = [Returned, Cancelled, Failed].includes(status);
    if (status === Posted ? Boolean(transfer.completedAt && transfer.otherBankResult) : Boolean(transfer.completedAt) !== isOver) say(`is ${status} and ${transfer.completedAt ? "finished" : "not finished"}`);
    if ((transfer.returnCode ?? null) !== (status === Returned ? transfer.otherBankResult : null)) say("its return code doesn't fit its state");
    if (Boolean(transfer.failure) !== (status === Failed)) say("its failure doesn't fit its state");
    this.checkHold(transfer, String(accountId), isOut, say);

    // Abroad, the recipient is on the transfer: no linked account or payee.
    if (externalTransferRules.isInternational(transfer)) {
      if (transfer.linkedAccountId || transfer.payeeId) say("abroad, and names a linked account or a payee");
      if (!transfer.foreign) say("abroad, without the country, currency and rate");
    } else {
      const [usedId, used, what] = externalTransferRules.isBillPay(transfer)
        ? [String(transfer.payeeId), this.payees, "payee"]
        : [String(transfer.linkedAccountId), this.links, "linked account"];
      this.countUse(usedId);
      if (!transfer.completedAt && used.get(usedId)?.memberId !== String(transfer.memberId)) say(`isn't finished, and its ${what} is gone`);
    }

    const sign = isOut ? -1 : 1;
    if (status === Processing) this.expectedClearing[kind.clearing] += sign * amountCents;
    if (status === Posted) this.expectedOutside += sign * amountCents;
    return this.journalsOf(transfer, String(accountId), isOut);
  }

  // Each use of a linked account or a payee: a transfer, or a schedule set
  // up with it (D54).
  public countUse(id: string) {
    this.uses.set(id, (this.uses.get(id) ?? 0) + 1);
  }

  // After the last transfer. `collectedCents`: checks collected through
  // EXTERNAL_SETTLEMENT_SIM (D65).
  public finish(collectedCents = 0) {
    for (const { relatedId } of this.holds.values()) this.problems.push(`A hold for a transfer with another bank has no transfer (${relatedId ? "it names one" : "it names none"})`);
    for (const [what, records] of [["A linked account", this.links], ["A payee", this.payees]] as const) {
      for (const [id, { uses }] of records) {
        const count = this.uses.get(id) ?? 0;
        if (uses !== count) this.problems.push(`${what} was used ${uses} times, and has ${count} transfers and schedules`);
      }
    }
    const expectations = [...Object.entries(this.expectedClearing), [GlCode.ExternalSettlement, this.expectedOutside + collectedCents]] as const;
    for (const [code, expected] of expectations) {
      const balanceCents = this.gl[code]?.balanceCents ?? 0;
      if (balanceCents !== expected) this.problems.push(`Internal account ${code}: ${balanceCents} cents, the transfers add up to ${expected}`);
    }
  }

  private journalsOf(transfer: ISteppedTransfer, accountId: string, isOut: boolean): ExpectedJournal[] {
    const kind = this.kindOf(transfer);
    const [clearing, outside] = [this.gl[kind.clearing]?.id, this.gl[GlCode.ExternalSettlement]?.id];
    const sides = (debit: string, credit: string) => (isOut ? { debit, credit } : { debit: credit, credit: debit });
    const expected: Partial<Record<TransferStatus, Omit<ExpectedJournal, "date">>> = {
      [Processing]: { type: isOut ? kind.out : JournalType.AchIn, ...sides(accountId, clearing) },
      [Posted]: { type: kind.settlement, ...sides(clearing, outside) },
      [Returned]: { type: kind.returned, ...sides(outside, accountId) },
    };
    const { history } = transfer;
    return history.flatMap(({ status, at }) => (expected[status] ? [{ ...expected[status], date: calendarDate.of(at) }] : []));
  }

  // Out: while it is pending. In: from the cut-off until the last step.
  private checkHold(transfer: ISteppedTransfer, accountId: string, isOut: boolean, say: (text: string) => void) {
    const { status, completedAt, history } = transfer;
    const wanted = isOut
      ? { [Pending]: HoldStatus.Active, [Cancelled]: HoldStatus.Released, [Failed]: HoldStatus.Released, [Processing]: HoldStatus.Consumed, [Posted]: HoldStatus.Consumed, [Returned]: HoldStatus.Consumed }[status]
      : { [Pending]: null, [Cancelled]: null, [Failed]: null, [Processing]: HoldStatus.Active, [Posted]: completedAt ? HoldStatus.Released : HoldStatus.Active, [Returned]: HoldStatus.Consumed }[status];
    const id = transfer.holdId ? String(transfer.holdId) : null;
    const hold = id ? this.holds.get(id) : undefined;
    if (id) this.holds.delete(id);
    if (!wanted) return void (id && say("has a hold, and shouldn't"));
    if (!hold) return void say("its hold is missing");
    if (hold.status !== wanted) say(`its hold is ${hold.status}, expected ${wanted}`);
    if (hold.reason !== this.kindOf(transfer).hold) say(`its hold is for ${hold.reason}`);
    if (hold.amountCents !== transfer.amountCents) say(`${transfer.amountCents} cents, its hold ${hold.amountCents}`);
    if (String(hold.accountId) !== accountId) say("its hold is on another account");
    if (String(hold.relatedId) !== String(transfer._id)) say("its hold doesn't name it");
    const releaseOn = isOut ? transfer.businessDate : transfer.availableOn;
    if (hold.releaseOn !== releaseOn) say(`its hold ends on ${hold.releaseOn}, expected ${releaseOn}`);
    if (wanted === HoldStatus.Active) return void (hold.endedAt && say("its hold is active and has an end"));
    const endedWith = isOut ? history[1]?.at : completedAt;
    const [ended, expected] = [hold.endedAt, endedWith].map((moment) => (moment ? calendarDate.of(moment) : "never"));
    if (ended !== expected) say(`its hold ended on ${ended}, expected ${expected}`);
  }

  private kindOf(transfer: ISteppedTransfer) {
    if (externalTransferRules.isInternational(transfer)) return KINDS.international;
    return externalTransferRules.isBillPay(transfer) ? KINDS.billpay : KINDS.ach;
  }
}
