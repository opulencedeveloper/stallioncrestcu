import mongoose, { ClientSession } from "mongoose";
import { AccountKind, AccountType } from "../account/enum";
import { IAccount } from "../account/interface";
import AuditLog from "../audit/entity";
import { AuditAction, AuditActorType } from "../audit/enum";
import { JobName, JobRunStatus } from "../job/enum";
import { JobRun } from "../job/entity";
import { calendarDate } from "../utils/calendar-date";
import Hold from "./entity";
import { HoldReason, HoldStatus } from "./enum";

const HOLDABLE = [AccountType.Checking, AccountType.Savings];
const STAFF_RELEASABLE = [HoldReason.Staff, HoldReason.CheckDeposit];

// The staff-hold part of the rebuild check (§4 rule 7, D69, D70). Read only.
class StaffHoldVerifier {
  public async run(accounts: Map<string, { name: string; account: IAccount }>, session: ClientSession): Promise<{ problems: string[]; staffHolds: number }> {
    const problems: string[] = [];

    // Each hold's audit records, by action.
    const audits = new Map<string, Set<string>>();
    const actions = [AuditAction.HoldPlaced, AuditAction.HoldReleased, AuditAction.HoldReleasedEarly];
    for await (const record of AuditLog.find({ action: mongoose.trusted({ $in: actions }) }, { action: 1, target: 1 }, { session }).lean().cursor()) {
      if (!record.target) continue;
      const set = audits.get(record.target.id) ?? new Set<string>();
      set.add(record.action);
      audits.set(record.target.id, set);
    }

    // The latest New York day hold-release finished without failures.
    const lastRun = await JobRun.findOne({ job: JobName.HoldRelease, status: JobRunStatus.Done }, { startedAt: 1 }, { session }).sort({ startedAt: -1 }).lean();
    const releasedThrough = lastRun ? calendarDate.of(lastRun.startedAt) : null;

    let staffHolds = 0;
    const filter = { $or: [{ reason: HoldReason.Staff }, { "endedBy.type": AuditActorType.Staff }] };
    for await (const hold of Hold.find(filter, null, { session }).lean().cursor()) {
      const id = String(hold._id);
      const own = audits.get(id) ?? new Set<string>();
      const running = accounts.get(String(hold.accountId));
      const name = `${hold.reason} hold ${hold.publicId ?? id}${running ? ` on ${running.name}` : ""}`;
      const byStaff = hold.endedBy?.type === AuditActorType.Staff;

      if (byStaff && !STAFF_RELEASABLE.includes(hold.reason)) problems.push(`${name}: released by staff, but only its transfer may end it`);
      if (hold.reason === HoldReason.CheckDeposit) {
        if (byStaff && !own.has(AuditAction.HoldReleasedEarly)) problems.push(`${name}: released early by staff without its hold.released_early record`);
        continue;
      }
      if (hold.reason !== HoldReason.Staff) continue;

      staffHolds += 1;
      if (hold.placedBy?.type !== AuditActorType.Staff || !hold.placedBy.id) problems.push(`${name}: not placed by a staff member`);
      if (!hold.staffReason) problems.push(`${name}: no reason`);
      if (!own.has(AuditAction.HoldPlaced)) problems.push(`${name}: no hold.placed record`);
      const account = running?.account;
      if (!account || account.kind !== AccountKind.Member || !HOLDABLE.includes(account.type)) problems.push(`${name}: not on a member's checking or savings`);
      if (typeof hold.availableAtPlacingCents !== "number" || hold.amountCents > hold.availableAtPlacingCents) problems.push(`${name}: took the available balance below zero when placed`);

      if (hold.status === HoldStatus.Released) {
        const endedByJob = hold.endedBy?.type === AuditActorType.Job && hold.endedBy.id === JobName.HoldRelease;
        if (!hold.endedBy || !(byStaff || endedByJob) || !hold.endedBy.id) problems.push(`${name}: released, but not by staff or hold-release`);
        if (!hold.endedAt) problems.push(`${name}: released without a time`);
        if (!own.has(AuditAction.HoldReleased)) problems.push(`${name}: no hold.released record`);
      } else if (hold.status === HoldStatus.Consumed) {
        problems.push(`${name}: used up, but a staff hold only ends by release`);
      } else if (hold.releaseOn && releasedThrough && hold.releaseOn <= releasedThrough) {
        problems.push(`${name}: still active after ${hold.releaseOn}, and hold-release ran on ${releasedThrough}`);
      }
    }
    return { problems, staffHolds };
  }
}

export const staffHoldVerifier = new StaffHoldVerifier();
