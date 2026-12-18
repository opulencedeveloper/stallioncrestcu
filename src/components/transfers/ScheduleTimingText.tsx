import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { scheduleContent as t } from "@/resources/schedules";
import { ScheduleTiming } from "@/types/schedule";
import { TransferDelay, TransferKind } from "@/utils/enum";
import { isStepped } from "@/utils/schedules";

// When a schedule's money moves, in plain words (D54): with another bank or
// a payee, when the date's transfer leaves and arrives, from dates the
// server worked out; otherwise on the date itself.
export default function ScheduleTimingText({ kind, timing, which }: { kind: TransferKind; timing: ScheduleTiming | null; which?: string }) {
  const isWorkday = !timing || timing.delay !== TransferDelay.NotBusinessDay;
  return (
    <Stack spacing={1} data-testid="schedule-timing">
      {isStepped(kind) && timing ? (
        <>
          <Typography sx={{ fontWeight: 600 }}>{t.timing(kind, timing, which)}</Typography>
          {/* True of every date: said always, and first when this one is such a day. */}
          <Typography data-testid="not-business-day" data-applies={isWorkday ? undefined : "yes"}>{t.notBusinessDay}</Typography>
        </>
      ) : (
        <Typography sx={{ fontWeight: 600 }}>{t.onItsDate}</Typography>
      )}
      <Typography color="textSecondary">{t.checkedThen}</Typography>
    </Stack>
  );
}
