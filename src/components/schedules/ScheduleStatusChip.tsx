import Chip from "@mui/material/Chip";
import { scheduleDateNames, scheduleStatusNames } from "@/resources/schedules";
import { ScheduleDateResult, ScheduleStatus } from "@/utils/enum";

const STATUS_COLORS = { [ScheduleStatus.Active]: "success.main", [ScheduleStatus.Finished]: "text.secondary", [ScheduleStatus.Cancelled]: "text.secondary" };
const DATE_COLORS = { [ScheduleDateResult.Made]: "success.main", [ScheduleDateResult.Skipped]: "warning.main", next: "text.secondary" };
const style = (color: string) => ({ color, borderColor: "currentColor", bgcolor: "background.paper", fontWeight: 600 });

// The word says it; the colour is an extra (design.md §11).
export function ScheduleStatusChip({ status }: { status: ScheduleStatus }) {
  return <Chip size="small" variant="outlined" label={scheduleStatusNames[status]} data-testid="schedule-status" sx={style(STATUS_COLORS[status])} />;
}

export function ScheduleDateChip({ result }: { result: ScheduleDateResult | "next" }) {
  return <Chip size="small" variant="outlined" label={scheduleDateNames[result]} data-testid="date-result" sx={style(DATE_COLORS[result])} />;
}
