"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useRef, useState } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import { ScheduleDateChip, ScheduleStatusChip } from "@/components/schedules/ScheduleStatusChip";
import BackLink from "@/components/shared/BackLink";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import LoadError from "@/components/shared/LoadError";
import ScheduleSummary from "@/components/transfers/ScheduleSummary";
import ScheduleTimingText from "@/components/transfers/ScheduleTimingText";
import { ROUTES } from "@/constants/routes";
import { SCHEDULE_API } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { useFocusAfterDialog } from "@/hooks/useFocusAfterDialog";
import { useScheduleAction } from "@/hooks/useScheduleAction";
import { schedulesContent as t, skipReasons } from "@/resources/schedules";
import { ScheduleDetails } from "@/types/schedule";
import { formatDate } from "@/utils/date";
import { ScheduleStatus } from "@/utils/enum";

const subtitle = { fontSize: "1.375rem" };
const row = { py: 1, borderTop: 1, borderColor: "outlineVariant", "&:first-of-type": { borderTop: 0, pt: 0 } };

// One schedule: what it moves, its dates so far with their results and
// transfers, what happens next, and Change, Skip next and Cancel (D54).
export default function SchedulePage({ id }: { id: string }) {
  const { data, isMissing, error, load } = useAccountData<{ schedule: ScheduleDetails }>(SCHEDULE_API.DETAIL(id));
  const [notice, setNotice] = useState<{ text: string; isError: boolean } | null>(null);
  const shown = useRef<HTMLDivElement>(null);
  const onDone = (_: unknown, text: string, isError: boolean) => {
    setNotice({ text, isError });
    load();
  };
  const skip = useScheduleAction(SCHEDULE_API.SKIP(id), onDone);
  const cancel = useScheduleAction(SCHEDULE_API.CANCEL(id), onDone);

  // The buttons pressed may be gone: the answer takes the focus.
  useFocusAfterDialog(shown, notice);

  if (isMissing) return <NotFoundMessage />;
  const schedule = data?.schedule ?? null;
  const isActive = schedule?.status === ScheduleStatus.Active;
  const open = (action: typeof skip) => () => {
    setNotice(null);
    action.open();
  };

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.SCHEDULES} label={t.all} />
        {error && <LoadError message={error} onRetry={load} />}
        {!schedule && !error && <RowsSkeleton label={t.loadingOne} />}
        {schedule && (
          <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
            <Typography variant="h1">{t.detailTitle}</Typography>
            <ScheduleStatusChip status={schedule.status} />
          </Stack>
        )}
      </Stack>
      {notice && (
        <Alert ref={shown} tabIndex={-1} severity={notice.isError ? "error" : "success"} role={notice.isError ? "alert" : "status"} data-testid="schedule-notice">
          {notice.text}
        </Alert>
      )}
      {schedule && (
        <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" }, alignItems: "start" }}>
          <Stack spacing={2}>
            <ScheduleSummary schedule={schedule} />
            {isActive && (
              <Stack direction={{ xs: "column", sm: "row" }} useFlexGap spacing={1} sx={{ flexWrap: "wrap" }}>
                <Button variant="outlined" href={ROUTES.CHANGE_SCHEDULE(schedule.id)}>{t.change}</Button>
                <Button variant="outlined" onClick={open(skip)}>{t.skip}</Button>
                <Button variant="outlined" color="error" onClick={open(cancel)}>{t.cancel}</Button>
              </Stack>
            )}
          </Stack>
          <Card>
            <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
              <Stack spacing={3}>
                <div data-testid="schedule-next-steps">
                  <Typography variant="h2" sx={{ ...subtitle, mb: 1 }}>{t.nextTitle}</Typography>
                  {isActive ? (
                    <Stack spacing={2}>
                      <Box component="ol" aria-label={t.upcoming} data-testid="schedule-upcoming" sx={{ listStyle: "none", m: 0, p: 0 }}>
                        {schedule.upcoming.map((date) => (
                          <Box component="li" key={date} data-date={date} sx={{ ...row, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
                            <Typography sx={{ fontWeight: 600 }}>{formatDate(date)}</Typography>
                            <ScheduleDateChip result="next" />
                          </Box>
                        ))}
                      </Box>
                      <ScheduleTimingText kind={schedule.kind} timing={schedule.timing} which="The next one" />
                    </Stack>
                  ) : (
                    <Typography>{t.noNext[schedule.status as Exclude<ScheduleStatus, ScheduleStatus.Active>]}</Typography>
                  )}
                </div>
                <div>
                  <Typography variant="h2" sx={{ ...subtitle, mb: 1 }}>{t.datesTitle}</Typography>
                  {schedule.dates.length === 0 ? (
                    <Typography color="textSecondary">{t.noDates}</Typography>
                  ) : (
                    <Box component="ol" data-testid="schedule-dates" sx={{ listStyle: "none", m: 0, p: 0 }}>
                      {schedule.dates.map(({ date, result, reason, reference }) => (
                        <Box component="li" key={date} data-date={date} data-result={result} sx={row}>
                          <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                            <Typography sx={{ fontWeight: 600 }}>{formatDate(date)}</Typography>
                            <ScheduleDateChip result={result} />
                          </Stack>
                          {reference && (
                            <Link href={ROUTES.TRANSFER(reference)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48 }}>
                              {t.viewTransfer(reference)}
                            </Link>
                          )}
                          {reason && <Typography data-testid="skip-reason">{t.skippedBecause(skipReasons[reason])}</Typography>}
                        </Box>
                      ))}
                    </Box>
                  )}
                </div>
              </Stack>
            </CardContent>
          </Card>
        </Box>
      )}
      {schedule?.nextDate && (
        <ConfirmDialog
          isOpen={skip.isOpen}
          title={t.skipTitle}
          body={t.skipBody(schedule.nextDate)}
          warning={skip.isUnknown ? t.unknown : null}
          error={skip.error}
          keep={t.keep}
          confirm={skip.isLoading ? t.skipping : skip.isUnknown ? t.tryAgain : t.skipConfirm}
          isLoading={skip.isLoading}
          onClose={skip.close}
          onConfirm={() => skip.confirm()}
        />
      )}
      <ConfirmDialog
        isOpen={cancel.isOpen}
        title={t.cancelTitle}
        body={t.cancelBody}
        warning={cancel.isUnknown ? t.unknown : null}
        error={cancel.error}
        keep={t.keep}
        confirm={cancel.isLoading ? t.cancelling : cancel.isUnknown ? t.tryAgain : t.cancelConfirm}
        isLoading={cancel.isLoading}
        onClose={cancel.close}
        onConfirm={() => cancel.confirm()}
      />
    </MemberPage>
  );
}
