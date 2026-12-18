import Amount from "@/components/shared/Amount";
import TransferSummary from "@/components/transfers/TransferSummary";
import { scheduleContent, schedulesContent as t } from "@/resources/schedules";
import { Schedule } from "@/types/schedule";
import { TransferKind } from "@/utils/enum";
import { hereName } from "@/utils/external-transfers";

// What a schedule moves, and when, as a list.
export default function ScheduleSummary({ schedule }: { schedule: Schedule }) {
  const { kind, from, to, otherName, amountCents, note, nextDate, lastDate } = schedule;
  const isIn = kind === TransferKind.ExternalIn;
  return (
    <TransferSummary
      rows={[
        [t.rows.kind, t.kindNames[kind]],
        [t.rows.from, isIn ? otherName : hereName(from)],
        [t.rows.to, isIn ? hereName(to) : (hereName(to) ?? otherName)],
        [t.rows.amount, <Amount key="amount" cents={amountCents} />],
        [t.rows.note, note],
        [t.rows.when, scheduleContent.words(schedule, nextDate)],
        [t.rows.ends, scheduleContent.endWords(kind, schedule, lastDate)],
      ]}
    />
  );
}
