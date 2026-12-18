import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Typography from "@mui/material/Typography";
import Amount from "@/components/shared/Amount";
import { ScheduleStatusChip } from "@/components/schedules/ScheduleStatusChip";
import { ROUTES } from "@/constants/routes";
import { scheduleContent, schedulesContent as t } from "@/resources/schedules";
import { Schedule } from "@/types/schedule";
import { hereName } from "@/utils/external-transfers";

// What it moves, in a few words: "Checking ••••1234 to Electric".
export const scheduleTitle = ({ kind, from, to, otherName }: Schedule) => t.what(kind, hereName(from), hereName(to), otherName);

// A list at every width. Each row opens its schedule.
export default function ScheduleRows({ schedules, label }: { schedules: Schedule[]; label: string }) {
  return (
    <Box component="ul" aria-label={label} data-testid="schedule-list" sx={{ listStyle: "none", m: 0, p: 0 }}>
      {schedules.map((schedule) => {
        const { id, kind, amountCents, nextDate, timing, status } = schedule;
        const sent = timing && scheduleContent.sentOn(timing);
        return (
          <Box component="li" key={id} data-testid="schedule-row" data-schedule={id} sx={{ borderTop: 1, borderColor: "outlineVariant" }}>
            <ButtonBase
              href={ROUTES.SCHEDULE(id)}
              sx={{
                width: "100%", minHeight: 56, py: 1.5, px: 1, borderRadius: 1, display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", columnGap: 2, rowGap: 0.5, textAlign: "left",
                "&:hover": { bgcolor: "surfaceContainer" },
                "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: -3 },
              }}
            >
              <Box component="span" sx={{ flex: "1 1 180px", minWidth: 0 }}>
                <Typography component="span" sx={{ display: "block", fontWeight: 500, overflowWrap: "anywhere" }}>{scheduleTitle(schedule)}</Typography>
                <Typography component="span" variant="body2" color="textSecondary" sx={{ display: "block" }}>
                  {t.kindNames[kind]} · {scheduleContent.words(schedule)}
                </Typography>
                {nextDate && (
                  <Typography component="span" variant="body2" data-testid="schedule-next" sx={{ display: "block", fontWeight: 600 }}>
                    {scheduleContent.next(nextDate)}
                    {sent && `, ${sent}`}
                  </Typography>
                )}
              </Box>
              <Box component="span" sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "flex-end", columnGap: 1.5, rowGap: 0.5, ml: "auto" }}>
                <Typography component="span" sx={{ fontWeight: 600 }}>
                  <Amount cents={amountCents} />
                </Typography>
                <ScheduleStatusChip status={status} />
              </Box>
            </ButtonBase>
          </Box>
        );
      })}
    </Box>
  );
}
