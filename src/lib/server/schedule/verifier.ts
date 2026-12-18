import { ClientSession } from "mongoose";
import AuditLog from "../audit/entity";
import { AuditAction, AuditTargetType } from "../audit/enum";
import config from "../config";
import { calendarDate } from "../utils/calendar-date";
import { Schedule, ScheduleDate } from "./entity";
import { ScheduleDateResult, ScheduleEndType, ScheduleFrequency, ScheduleSkipReason, ScheduleStatus } from "./enum";
import { IScheduleDate } from "./interface";

// A transfer a schedule made, as the transfer check found it.
export interface ScheduledTransfer {
  id: string;
  scheduleId: string;
  date: string;
  idempotencyKey: string;
}

// The part of ledger:verify about schedules (D54): each date that came is
// kept once, never early, with its transfer or its reason; the schedule's
// counts, state and slot fit its dates (a unique index keeps two active
// ones out of one slot, so 25 at most); and every transfer a schedule made
// has its date. Reads only. Messages name a schedule by its public id,
// never a member.
class ScheduleVerifier {
  public async run(made: ScheduledTransfer[], session: ClientSession) {
    const problems: string[] = [];
    const created = new Set<string>();
    for await (const { target } of AuditLog.find({ "target.type": AuditTargetType.Schedule, action: AuditAction.ScheduleCreated }, { target: 1 }, { session }).lean().cursor()) {
      created.add(target!.id);
    }
    const datesOf = new Map<string, (IScheduleDate & { _id: unknown })[]>();
    for await (const record of ScheduleDate.find({}, null, { session }).lean().cursor()) {
      const id = String(record.scheduleId);
      datesOf.set(id, [...(datesOf.get(id) ?? []), record]);
    }
    const transfers = new Map(made.map((transfer) => [`${transfer.scheduleId} ${transfer.date}`, transfer]));
    const claimed = new Set<string>();
    let schedules = 0;

    for await (const schedule of Schedule.find({}, null, { session }).lean().cursor()) {
      schedules += 1;
      const id = String(schedule._id);
      const say = (text: string) => problems.push(`Schedule ${schedule.publicId}: ${text}`);
      const isActive = schedule.status === ScheduleStatus.Active;
      if (!created.has(id)) say("no audit record of it being set up");
      if (isActive !== Boolean(schedule.nextDate)) say(`is ${schedule.status} with ${schedule.nextDate ? "a" : "no"} next date`);
      if (isActive !== (schedule.slot !== undefined && schedule.slot !== null)) say(`is ${schedule.status} with ${isActive ? "no slot" : "a slot"}`);
      if (isActive && (schedule.slot! < 1 || schedule.slot! > config.schedules.max)) say(`its slot ${schedule.slot} is outside 1 to ${config.schedules.max}`);

      const dates = (datesOf.get(id) ?? []).sort((a, b) => (a.date < b.date ? -1 : 1));
      datesOf.delete(id);
      if (schedule.datesRun !== dates.length) say(`${schedule.datesRun} dates counted, ${dates.length} kept`);
      const { end } = schedule;
      if (schedule.frequency === ScheduleFrequency.Once && dates.length > 1) say("a one-time schedule with more than one date");
      if (end.type === ScheduleEndType.Count && dates.length > end.count!) say(`${dates.length} dates, its end allows ${end.count}`);
      if (schedule.nextDate && dates.length && schedule.nextDate <= dates[dates.length - 1].date) say("its next date isn't after the last one that came");
      if (schedule.nextDate && end.type === ScheduleEndType.Date && schedule.nextDate > end.date!) say("its next date is after its end");

      for (const record of dates) {
        const where = `the date ${record.date}`;
        if (String(record.memberId) !== String(schedule.memberId)) say(`${where} belongs to another member`);
        if (record.date < schedule.startDate) say(`${where} is before its first date`);
        if (end.type === ScheduleEndType.Date && record.date > end.date!) say(`${where} is after its end`);
        // The job never runs a date early: from 00:00 New York time on it.
        // Only the member skips one before it comes.
        const byMember = record.reason === ScheduleSkipReason.SkippedByMember;
        if (!byMember && record.date > calendarDate.of(record.ranAt)) say(`${where} ran early, on ${calendarDate.of(record.ranAt)}`);
        if (record.idempotencyKey !== `schedule:${id}:${record.date}`) say(`${where} has another key`);
        const transfer = transfers.get(`${id} ${record.date}`);
        if (record.result === ScheduleDateResult.Made) {
          if (record.reason) say(`${where} was made and has a reason`);
          if (!transfer || String(record.transferId) !== transfer.id) say(`${where} was made, and its transfer is missing`);
          else claimed.add(transfer.id);
        } else {
          if (!record.reason) say(`${where} was skipped without a reason`);
          if (record.transferId || transfer) say(`${where} was skipped, and has a transfer`);
        }
      }
    }
    for (const [, records] of datesOf) problems.push(`${records.length} schedule date(s) without their schedule`);
    for (const transfer of made) {
      if (!claimed.has(transfer.id)) problems.push(`A transfer made for a schedule's date ${transfer.date} has no record of that date`);
      if (transfer.idempotencyKey !== `schedule:${transfer.scheduleId}:${transfer.date}`) problems.push(`A transfer made for a schedule's date ${transfer.date} has another key`);
    }
    return { schedules, problems };
  }
}

export const scheduleVerifier = new ScheduleVerifier();
