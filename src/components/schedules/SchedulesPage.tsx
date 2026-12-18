"use client";

import EventRepeatRounded from "@mui/icons-material/EventRepeatRounded";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import ScheduleRows from "@/components/schedules/ScheduleRows";
import BackLink from "@/components/shared/BackLink";
import EmptyState from "@/components/shared/EmptyState";
import LoadError from "@/components/shared/LoadError";
import { ROUTES } from "@/constants/routes";
import { SCHEDULE_API } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { schedulesContent as t } from "@/resources/schedules";
import { Schedule } from "@/types/schedule";
import { ScheduleStatus } from "@/utils/enum";

const subtitle = { fontSize: "1.375rem" };

// Active schedules, then finished and cancelled ones (D54).
export default function SchedulesPage() {
  const { data, error, load } = useAccountData<{ schedules: Schedule[] }>(SCHEDULE_API.LIST);
  const active = data?.schedules.filter(({ status }) => status === ScheduleStatus.Active) ?? [];
  const finished = data?.schedules.filter(({ status }) => status !== ScheduleStatus.Active) ?? [];

  const section = (title: string, list: Schedule[], none: string, testId: string) => (
    <Card component="section" aria-labelledby={`${testId}-title`} data-testid={testId}>
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          <Typography id={`${testId}-title`} variant="h2" sx={subtitle}>{title}</Typography>
          {list.length ? <ScheduleRows schedules={list} label={title} /> : <Typography color="textSecondary">{none}</Typography>}
        </Stack>
      </CardContent>
    </Card>
  );

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.MOVE_MONEY} label={t.moveMoney} />
        <Typography variant="h1">{t.title}</Typography>
        <Typography color="textSecondary">{t.intro}</Typography>
      </Stack>
      {error && <LoadError message={error} onRetry={load} />}
      {!data && !error && <RowsSkeleton label={t.loading} rows={3} />}
      {data && data.schedules.length === 0 && (
        <Card>
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <EmptyState testId="schedules-empty" icon={<EventRepeatRounded />} text={t.empty} action={<Button variant="contained" href={ROUTES.MOVE_MONEY}>{t.moveMoney}</Button>} />
          </CardContent>
        </Card>
      )}
      {data && data.schedules.length > 0 && (
        <>
          {section(t.active, active, t.noneActive, "schedules-active")}
          {section(t.finished, finished, t.noneFinished, "schedules-finished")}
        </>
      )}
    </MemberPage>
  );
}
