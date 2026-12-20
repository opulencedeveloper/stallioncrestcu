import mongoose, { ClientSession } from "mongoose";
import config from "../config";
import { AccountKind, AccountType, GlCode } from "../account/enum";
import { IAccount } from "../account/interface";
import { clock } from "../clock/service";
import { AuditActorType } from "../audit/enum";
import Hold from "../hold/entity";
import { HoldReason, HoldStatus } from "../hold/enum";
import { EntrySide, JournalType } from "../ledger/enum";
import { UsageKind } from "../transfer/enum";
import { calendarDate } from "../utils/calendar-date";
import { CheckDeposit, CheckImage } from "./entity";
import { CheckDepositStatus, CheckImageSide } from "./enum";
import { checkDepositRules } from "./rules";

interface Known {
  name: string;
  account: IAccount;
}
interface KnownJournal {
  reference: string;
  type: JournalType;
  effectiveDate: string;
  relatedId?: unknown;
}
interface Move {
  accountId: string;
  side: EntrySide;
  amountCents: number;
}

const DAY_MS = 86_400_000;
const KEPT = new Date("9999-12-31T00:00:00.000Z").getTime();
// The job runs at least daily: an image this late is a mistake, earlier
// only waiting.
const LATE_MS = DAY_MS;

// The part of ledger:verify about mobile check deposits (architecture.md §4
// rule 7, D63-D66): each deposit's journal, holds and collection against its
// state, CHECK_CLEARING, the day's limit records, and the images kept no
// longer than their date. Reads only, from the caller's snapshot.
class CheckDepositVerifier {
  public async run(accounts: Map<string, Known>, journals: Map<string, KnownJournal>, moves: Map<string, Move[]>, session: ClientSession) {
    const problems: string[] = [];
    const notes: string[] = [];
    const now = clock.now();
    const glId = (code: GlCode) => [...accounts].find(([, { account }]) => account.glCode === code)?.[0];
    const [clearingId, outsideId] = [glId(GlCode.CheckClearing), glId(GlCode.ExternalSettlement)];

    const holds = new Map<string, { _id: unknown; amountCents: number; releaseOn: string | null; status: HoldStatus; endedAt: Date | null; endedBy: { type: string } | null; accountId: unknown }[]>();
    for await (const hold of Hold.find({ reason: HoldReason.CheckDeposit }, null, { session }).lean().cursor()) {
      const id = String(hold.relatedId);
      holds.set(id, [...(holds.get(id) ?? []), hold]);
    }
    const images = new Map<string, { side: CheckImageSide; memberId: unknown; depositId: unknown; deleteAfter: Date; deletedAt: Date | null; fileId: unknown; uploadedAt: Date }>();
    for await (const image of CheckImage.find({}, null, { session }).lean().cursor()) images.set(String(image._id), image);
    const files = new Set((await mongoose.connection.db!.collection("check_images.files").find({}, { projection: { _id: 1 }, session }).toArray()).map(({ _id }) => String(_id)));

    const claimed = new Set<string>();
    const usage = new Map<string, { sentCents: number; count: number }>();
    let notCollected = 0;
    let collectedCents = 0;
    let deposits = 0;
    for await (const deposit of CheckDeposit.find({}, null, { session }).lean().cursor()) {
      deposits += 1;
      const id = String(deposit._id);
      const name = `Check deposit ${deposit.publicId}`;
      const account = accounts.get(String(deposit.accountId))?.account;
      if (!account || account.kind !== AccountKind.Member || String(account.memberId) !== String(deposit.memberId) || ![AccountType.Checking, AccountType.Savings].includes(account.type)) {
        problems.push(`${name}: not into the member's own checking or savings`);
      }
      if (deposit.amountCents > config.checkDeposits.perCheckCents) problems.push(`${name}: over the per-check limit`);
      for (const [side, imageId] of [[CheckImageSide.Front, deposit.frontImageId], [CheckImageSide.Back, deposit.backImageId]] as const) {
        const image = images.get(String(imageId));
        if (!image || image.side !== side || String(image.depositId) !== id || String(image.memberId) !== String(deposit.memberId)) problems.push(`${name}: its ${side} image isn't its own`);
      }
      // Counted on the day it was submitted, unless rejected.
      if (deposit.status !== CheckDepositStatus.Rejected) {
        const key = `${deposit.memberId} ${UsageKind.CheckDeposit} ${deposit.submittedOn}`;
        const used = usage.get(key) ?? { sentCents: 0, count: 0 };
        usage.set(key, { sentCents: used.sentCents + deposit.amountCents, count: used.count + 1 });
      }
      if (deposit.submittedOn !== calendarDate.of(deposit.submittedAt)) problems.push(`${name}: counted on ${deposit.submittedOn}, submitted on ${calendarDate.of(deposit.submittedAt)}`);

      const own = holds.get(id) ?? [];
      holds.delete(id);
      if (deposit.status !== CheckDepositStatus.Approved) {
        if (deposit.journalId || deposit.collectionJournalId || own.length) problems.push(`${name}: ${deposit.status} with a journal or a hold`);
        if (deposit.status === CheckDepositStatus.Rejected && (!deposit.rejectReason || !deposit.decidedAt)) problems.push(`${name}: rejected without a reason`);
      } else {
        const decidedAt = deposit.decidedAt!;
        const bankingDay = checkDepositRules.bankingDayOf(decidedAt);
        const expected = checkDepositRules.holdsOf(deposit.amountCents, bankingDay);
        if (deposit.bankingDay !== bankingDay || deposit.firstReleaseOn !== expected.firstReleaseOn || deposit.secondReleaseOn !== expected.secondReleaseOn) {
          problems.push(`${name}: banking day ${deposit.bankingDay} with releases ${deposit.firstReleaseOn} and ${deposit.secondReleaseOn}, approved at that moment gives ${bankingDay}, ${expected.firstReleaseOn} and ${expected.secondReleaseOn}`);
        }
        if (deposit.reviewedAmountCents !== deposit.amountCents) problems.push(`${name}: approved with another amount read`);
        // Its one journal: CHECK_CLEARING → the account, dated the day it posted.
        const journalId = deposit.journalId ? String(deposit.journalId) : "";
        const journal = journals.get(journalId);
        claimed.add(journalId);
        if (!journal || journal.type !== JournalType.CheckDeposit || String(journal.relatedId) !== id) problems.push(`${name}: its check_deposit journal is missing`);
        else {
          if (journal.effectiveDate !== calendarDate.of(decidedAt)) problems.push(`${name}: its journal is dated ${journal.effectiveDate}, approved ${calendarDate.of(decidedAt)}`);
          if (!this.moves(moves.get(journalId), clearingId, String(deposit.accountId), deposit.amountCents)) problems.push(`${name}: its journal doesn't move ${deposit.amountCents} from CHECK_CLEARING to the account`);
        }
        // Its holds: the first $275.00 and the rest, each with its date.
        const wanted = [{ amountCents: expected.firstCents, releaseOn: expected.firstReleaseOn }, ...(expected.restCents ? [{ amountCents: expected.restCents, releaseOn: expected.secondReleaseOn }] : [])];
        const found = own.map(({ amountCents, releaseOn }) => `${amountCents} ${releaseOn}`).sort();
        if (JSON.stringify(found) !== JSON.stringify(wanted.map(({ amountCents, releaseOn }) => `${amountCents} ${releaseOn}`).sort())) problems.push(`${name}: holds ${found.join(", ") || "none"}, expected ${wanted.map(({ amountCents, releaseOn }) => `${amountCents} ${releaseOn}`).join(", ")}`);
        for (const hold of own) {
          if (String(hold.accountId) !== String(deposit.accountId)) problems.push(`${name}: a hold on another account`);
          // Early only by staff (D70); its audit record is checked with the
          // staff holds (hold/verifier.ts).
          const isEarly = hold.status === HoldStatus.Released && hold.endedAt && calendarDate.of(hold.endedAt) < (hold.releaseOn ?? "");
          if (isEarly && hold.endedBy?.type !== AuditActorType.Staff) problems.push(`${name}: a hold released before ${hold.releaseOn}`);
          if (hold.status === HoldStatus.Consumed) problems.push(`${name}: a hold used up`);
        }
        // Collected once, on or after the second business day.
        if (deposit.collectionJournalId) {
          const collectionId = String(deposit.collectionJournalId);
          const collection = journals.get(collectionId);
          claimed.add(collectionId);
          if (!collection || collection.type !== JournalType.CheckCollection || String(collection.relatedId) !== id) problems.push(`${name}: its check_collection journal is missing`);
          else {
            if (collection.effectiveDate < deposit.secondReleaseOn!) problems.push(`${name}: collected ${collection.effectiveDate}, before ${deposit.secondReleaseOn}`);
            if (!this.moves(moves.get(collectionId), outsideId, clearingId, deposit.amountCents)) problems.push(`${name}: its collection doesn't move ${deposit.amountCents} from EXTERNAL_SETTLEMENT_SIM to CHECK_CLEARING`);
          }
          collectedCents += deposit.amountCents;
        } else {
          notCollected += deposit.amountCents;
        }
      }
      if (deposit.imagesDeletedAt) {
        for (const imageId of [deposit.frontImageId, deposit.backImageId]) if (!images.get(String(imageId))?.deletedAt) problems.push(`${name}: says its images are deleted, and one isn't`);
      }
      // Kept while it waits; 30 days after the decision.
      const keepUntil = deposit.decidedAt ? deposit.decidedAt.getTime() + config.checkDeposits.decidedImageDays * DAY_MS : KEPT;
      for (const imageId of [deposit.frontImageId, deposit.backImageId]) {
        const image = images.get(String(imageId));
        if (image && !image.deletedAt && image.deleteAfter.getTime() !== keepUntil) problems.push(`${name}: an image is kept until ${image.deleteAfter.toISOString()}`);
      }
    }
    for (const [id, journal] of journals) {
      if ((journal.type === JournalType.CheckDeposit || journal.type === JournalType.CheckCollection) && !claimed.has(id)) problems.push(`Journal ${journal.reference}: a ${journal.type} without its deposit`);
    }
    for (const list of holds.values()) for (const hold of list) problems.push(`A check deposit hold (${String(hold._id)}) has no approved deposit`);

    // CHECK_CLEARING: + the approved deposits not collected yet (owner,
    // 2026-12-19).
    const clearing = clearingId ? accounts.get(clearingId)!.account.balanceCents : 0;
    if (clearing !== notCollected) problems.push(`Internal account CHECK_CLEARING: ${clearing} cents, the approved deposits not collected add up to ${notCollected}`);

    // No stored image past its date; one not submitted is kept 24 hours.
    for (const [id, image] of images) {
      const hasFile = Boolean(image.fileId) && files.has(String(image.fileId));
      if (image.deletedAt) {
        if (hasFile) problems.push(`Check image ${id}: deleted, but its file is still stored`);
        continue;
      }
      if (!image.depositId && image.deleteAfter.getTime() !== image.uploadedAt.getTime() + config.checkDeposits.unsubmittedImageMs) problems.push(`Check image ${id}: not submitted, kept until ${image.deleteAfter.toISOString()}`);
      const late = now.getTime() - image.deleteAfter.getTime();
      // A file already gone past its date: the job stopped between the two
      // steps and finishes it next time.
      if (!hasFile && late < 0) problems.push(`Check image ${id}: its file is missing`);
      if (late > LATE_MS && hasFile) problems.push(`Check image ${id}: stored past its deletion date`);
      else if (late >= 0) notes.push(`Check image ${id}: waiting for check-images`);
    }
    return { problems, notes, deposits, usage, collectedCents };
  }

  private moves(list: Move[] | undefined, debitId: string | undefined, creditId: string | undefined, amountCents: number) {
    if (!list || list.length !== 2) return false;
    const debit = list.find(({ side }) => side === EntrySide.Debit);
    const credit = list.find(({ side }) => side === EntrySide.Credit);
    return debit?.accountId === debitId && credit?.accountId === creditId && debit?.amountCents === amountCents && credit?.amountCents === amountCents;
  }
}

export const checkDepositVerifier = new CheckDepositVerifier();
