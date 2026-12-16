import { ClientSession } from "mongoose";
import { GlCode } from "../account/enum";
import { AuditAction } from "../audit/enum";
import Hold from "../hold/entity";
import { HoldReason, HoldStatus } from "../hold/enum";
import { IHold } from "../hold/interface";
import { JournalType } from "../ledger/enum";
import LinkedAccount from "../linked-account/entity";
import { TransferKind, TransferStatus } from "../transfer/enum";
import { VerifiedAccount } from "../transfer/verifier";
import { calendarDate } from "../utils/calendar-date";
import { IExternalTransfer } from "./interface";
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

// The part of ledger:verify about transfers with other banks (D50): every
// one has exactly the journals and the hold its state asks for, and what is
// between the banks is exactly what is on its way. Reads only.
export class ExternalTransferCheck {
  private readonly holds = new Map<string, IHold>();
  private readonly links = new Map<string, { memberId: string; uses: number }>();
  private readonly uses = new Map<string, number>();
  private readonly gl: Record<string, { id: string; balanceCents: number }> = {};
  private expectedClearing = 0;
  private expectedOutside = 0;

  constructor(
    private readonly accounts: Map<string, VerifiedAccount>,
    private readonly audited: Set<string>,
    private readonly problems: string[],
  ) {}

  public async load(session: ClientSession) {
    for await (const hold of Hold.find({ reason: HoldReason.AchPending }, null, { session }).lean().cursor()) this.holds.set(String(hold._id), hold);
    for await (const { _id, memberId, uses } of LinkedAccount.find({}, null, { session }).lean().cursor()) this.links.set(String(_id), { memberId: String(memberId), uses });
    for (const [id, { account }] of this.accounts) if (account.glCode) this.gl[account.glCode] = { id, balanceCents: account.balanceCents };
    return this;
  }

  // Checks everything but the journals, and says which ones it must have.
  public check(transfer: IExternalTransfer): ExpectedJournal[] {
    const { status, amountCents, history, createdAt } = transfer;
    const name = `Transfer ${transfer.reference}`;
    const say = (text: string) => this.problems.push(`${name}: ${text}`);
    const isOut = transfer.kind === TransferKind.ExternalOut;
    const [accountId, other] = isOut ? [transfer.fromAccountId, transfer.toAccountId] : [transfer.toAccountId, transfer.fromAccountId];
    if (!accountId || String(this.accounts.get(String(accountId))?.account.memberId) !== String(transfer.memberId)) say("the account here isn't the member's");
    if (other) say("names a second account here");

    const path = history.map((step) => step.status);
    if (!PATHS.includes(String(path))) say(`went through ${path.join(", ") || "nothing"}`);
    if (path[path.length - 1] !== status) say(`is ${status}, but its last step is ${path[path.length - 1]}`);
    if (history.some(({ at }, index) => index > 0 && at < history[index - 1].at)) say("its steps are out of order");
    for (const reached of path) if (!this.audited.has(`${this.action(reached)} ${transfer._id}`)) say(`no audit record for ${reached}`);

    const { availableOn, ...dates } = externalTransferRules.datesFor(createdAt);
    if (transfer.effectiveDate !== calendarDate.of(createdAt)) say(`dated ${transfer.effectiveDate}, submitted on ${calendarDate.of(createdAt)}`);
    for (const key of ["businessDate", "settlesOn", "returnsOn"] as const) if (transfer[key] !== dates[key]) say(`its ${key} is ${transfer[key]}, expected ${dates[key]}`);
    if (!isOut && transfer.availableOn !== availableOn) say(`its availableOn is ${transfer.availableOn}, expected ${availableOn}`);

    const isOver = [Returned, Cancelled, Failed].includes(status);
    if (status === Posted ? Boolean(transfer.completedAt && transfer.otherBankResult) : Boolean(transfer.completedAt) !== isOver) say(`is ${status} and ${transfer.completedAt ? "finished" : "not finished"}`);
    if ((transfer.returnCode ?? null) !== (status === Returned ? transfer.otherBankResult : null)) say("its return code doesn't fit its state");
    if (Boolean(transfer.failure) !== (status === Failed)) say("its failure doesn't fit its state");
    this.checkHold(transfer, String(accountId), isOut, say);

    const linkId = String(transfer.linkedAccountId);
    this.uses.set(linkId, (this.uses.get(linkId) ?? 0) + 1);
    if (!transfer.completedAt && this.links.get(linkId)?.memberId !== String(transfer.memberId)) say("isn't finished, and its linked account is gone");

    const sign = isOut ? -1 : 1;
    if (status === Processing) this.expectedClearing += sign * amountCents;
    if (status === Posted) this.expectedOutside += sign * amountCents;
    return this.journalsOf(transfer, String(accountId), isOut);
  }

  // After the last transfer.
  public finish() {
    for (const { relatedId } of this.holds.values()) this.problems.push(`A hold for a transfer with another bank has no transfer (${relatedId ? "it names one" : "it names none"})`);
    for (const [id, { uses }] of this.links) {
      const count = this.uses.get(id) ?? 0;
      if (uses !== count) this.problems.push(`A linked account was used ${uses} times, and has ${count} transfers`);
    }
    for (const [code, expected] of [[GlCode.AchClearing, this.expectedClearing], [GlCode.ExternalSettlement, this.expectedOutside]] as const) {
      const balanceCents = this.gl[code]?.balanceCents ?? 0;
      if (balanceCents !== expected) this.problems.push(`Internal account ${code}: ${balanceCents} cents, the transfers add up to ${expected}`);
    }
  }

  private journalsOf({ history }: IExternalTransfer, accountId: string, isOut: boolean): ExpectedJournal[] {
    const [clearing, outside] = [this.gl[GlCode.AchClearing]?.id, this.gl[GlCode.ExternalSettlement]?.id];
    const sides = (debit: string, credit: string) => (isOut ? { debit, credit } : { debit: credit, credit: debit });
    const expected: Partial<Record<TransferStatus, Omit<ExpectedJournal, "date">>> = {
      [Processing]: { type: isOut ? JournalType.AchOut : JournalType.AchIn, ...sides(accountId, clearing) },
      [Posted]: { type: JournalType.AchSettlement, ...sides(clearing, outside) },
      [Returned]: { type: JournalType.AchReturn, ...sides(outside, accountId) },
    };
    return history.flatMap(({ status, at }) => (expected[status] ? [{ ...expected[status], date: calendarDate.of(at) }] : []));
  }

  // Out: while it is pending. In: from the cut-off until the last step.
  private checkHold(transfer: IExternalTransfer, accountId: string, isOut: boolean, say: (text: string) => void) {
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

  private action(status: TransferStatus) {
    return `transfer.external.${status}` as AuditAction;
  }
}
