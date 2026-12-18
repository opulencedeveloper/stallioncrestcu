import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import ScheduleSummary from "@/components/transfers/ScheduleSummary";
import ScheduleTimingText from "@/components/transfers/ScheduleTimingText";
import { ROUTES } from "@/constants/routes";
import { moveMoneyContent as t } from "@/resources/transfers";
import { ScheduleDoneProps } from "@/types/transfer";

// A schedule set up (D54): the server's answer, not what the review showed.
export default function ScheduleDone({ heading, schedule }: ScheduleDoneProps) {
  return (
    <Stack spacing={3} sx={{ maxWidth: 560 }}>
      {heading}
      <Alert severity="success" role="status" data-testid="schedule-done">{t.doneScheduleBody}</Alert>
      <ScheduleSummary schedule={schedule} />
      <ScheduleTimingText kind={schedule.kind} timing={schedule.timing} />
      <Stack direction={{ xs: "column", sm: "row" }} useFlexGap spacing={2} sx={{ flexWrap: "wrap" }}>
        <Button variant="contained" size="large" href={ROUTES.SCHEDULE(schedule.id)}>{t.viewSchedule}</Button>
        <Button variant="outlined" size="large" href={ROUTES.MOVE_MONEY}>{t.another}</Button>
      </Stack>
    </Stack>
  );
}
