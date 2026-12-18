"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter } from "next/navigation";
import { FormEvent, useLayoutEffect, useState } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import BackLink from "@/components/shared/BackLink";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import LoadError from "@/components/shared/LoadError";
import { DateField, EndFields, MonthDayField } from "@/components/transfers/WhenFields";
import { ROUTES } from "@/constants/routes";
import { SCHEDULE_API } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { useAccounts } from "@/hooks/useAccounts";
import { useScheduleAction } from "@/hooks/useScheduleAction";
import { schedulesContent as t } from "@/resources/schedules";
import { moveMoneyContent } from "@/resources/transfers";
import { ScheduleChangeErrors, ScheduleChangeForm, ScheduleDetails } from "@/types/schedule";
import { ScheduleFrequency, ScheduleStatus } from "@/utils/enum";
import { parseDollarsToCents } from "@/utils/money";
import { changeFormOf, changesOf, checkChange } from "@/utils/schedules";

const ORDER: (keyof ScheduleChangeForm)[] = ["amount", "nextDate", "monthDay", "endCount", "endDate"];

// The amount, the next date and the end. Only dates still to come change.
export default function ChangeSchedulePage({ id }: { id: string }) {
  const router = useRouter();
  const { data, isMissing, error: loadError, load } = useAccountData<{ schedule: ScheduleDetails }>(SCHEDULE_API.DETAIL(id));
  const { today } = useAccounts();
  const schedule = data?.schedule ?? null;
  const [typed, setTyped] = useState<ScheduleChangeForm | null>(null);
  const [errors, setErrors] = useState<ScheduleChangeErrors>({});
  const [changes, setChanges] = useState<object | null>(null);
  const save = useScheduleAction(SCHEDULE_API.CHANGE(id), (_, text, isError) => {
    // In place of this form: Back goes to the schedule's list.
    if (!isError) router.replace(ROUTES.SCHEDULE(id));
    else load();
  });
  // Filled from the schedule until something is typed.
  const form = typed ?? (schedule && changeFormOf(schedule));

  useLayoutEffect(() => {
    const first = ORDER.find((name) => errors[name]);
    if (first) document.getElementById(`change-${first}`)?.focus();
  }, [errors]);

  if (isMissing) return <NotFoundMessage />;

  const change = (values: Partial<ScheduleChangeForm>) => setTyped({ ...form!, ...values });
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!schedule || !form) return;
    const amountCents = parseDollarsToCents(form.amount);
    const found: ScheduleChangeErrors = { ...(!amountCents && { amount: moveMoneyContent.errors.amount }), ...checkChange(schedule, form, today) };
    setErrors(found);
    if (Object.keys(found).length) return;
    const next = changesOf(schedule, form, amountCents);
    if (!Object.keys(next).length) return setErrors({ amount: t.nothingChanged });
    setChanges(next);
    save.open();
  };

  const isActive = schedule?.status === ScheduleStatus.Active;
  const field = (name: keyof ScheduleChangeForm) => ({ value: form?.[name] ?? "", error: errors[name] });

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.SCHEDULE(id)} label={t.back} />
        <Typography variant="h1">{t.changeTitle}</Typography>
        <Typography color="textSecondary">{t.changeIntro}</Typography>
      </Stack>
      {loadError && <LoadError message={loadError} onRetry={load} />}
      {!schedule && !loadError && <RowsSkeleton label={t.loadingOne} />}
      {schedule && !isActive && <Alert severity="info" role="status">{t.notActive}</Alert>}
      {schedule && isActive && form && (
        <Box component="form" method="post" noValidate onSubmit={onSubmit} sx={{ maxWidth: 560 }}>
          <Stack spacing={3}>
            <TextField
              id="change-amount"
              label={t.amount}
              {...field("amount")}
              helperText={errors.amount}
              error={Boolean(errors.amount)}
              onChange={(event) => change({ amount: event.target.value })}
              required
              slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20 } }}
            />
            {schedule.frequency === ScheduleFrequency.Monthly && <MonthDayField id="change-monthDay" value={form.monthDay} error={errors.monthDay} onChange={(monthDay) => change({ monthDay })} />}
            <DateField id="change-nextDate" label={t.nextDate} value={form.nextDate} error={errors.nextDate} today={today} onChange={(nextDate) => change({ nextDate })} />
            {schedule.frequency !== ScheduleFrequency.Once && <EndFields idPrefix="change" values={form} errors={errors} today={today} onChange={change} />}
            <Button type="submit" variant="contained" size="large" disabled={save.isLoading}>{t.save}</Button>
          </Stack>
        </Box>
      )}
      <ConfirmDialog
        isOpen={save.isOpen}
        title={t.saveTitle}
        body={t.saveBody}
        warning={save.isUnknown ? t.unknown : null}
        error={save.error}
        keep={t.keep}
        confirm={save.isLoading ? t.saving : save.isUnknown ? t.tryAgain : t.saveConfirm}
        isLoading={save.isLoading}
        onClose={save.close}
        onConfirm={() => changes && save.confirm(changes)}
      />
    </MemberPage>
  );
}
