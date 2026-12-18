import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormLabel from "@mui/material/FormLabel";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { ReactNode } from "react";
import { LAST_DAY, SCHEDULE_MAX_COUNT } from "@/constants/transfers";
import { scheduleContent as t } from "@/resources/schedules";
import { MoveWhen, ScheduleEndType, ScheduleFrequency } from "@/utils/enum";
import { dateRange } from "@/utils/schedules";

export const DAYS = Array.from({ length: 28 }, (_, index) => index + 1);
const labelAbove = { inputLabel: { shrink: true } };

type Values = { when?: MoveWhen; date?: string; frequency?: ScheduleFrequency; monthDay: string; startDate?: string; nextDate?: string; endType: ScheduleEndType; endCount: string; endDate: string };
type Errors = Partial<Record<keyof Values, string>>;

export interface WhenFieldsProps {
  // "transfer" on Move money, "change" on the change form.
  idPrefix: string;
  values: Values;
  errors: Errors;
  today: string | null;
  onChange: (values: Partial<Values>) => void;
}

// A text field for a date: the browser's own date picker, which a keyboard
// can use, between tomorrow and 365 days ahead.
export function DateField({ id, label, value, error, hint, today, onChange }: { id: string; label: string; value: string; error?: string; hint?: string; today: string | null; onChange: (value: string) => void }) {
  return (
    <TextField
      id={id}
      type="date"
      label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      error={Boolean(error)}
      helperText={error ?? hint}
      required
      slotProps={{ ...labelAbove, htmlInput: today ? dateRange(today) : {} }}
    />
  );
}

export function RadioChoice<T extends string>({ id, label, value, options, onChange }: { id: string; label: string; value: T; options: Record<T, string>; onChange: (value: T) => void }) {
  return (
    <FormControl component="fieldset">
      <FormLabel component="legend">{label}</FormLabel>
      <RadioGroup value={value} onChange={(event) => onChange(event.target.value as T)}>
        {(Object.entries(options) as [T, string][]).map(([option, text], index) => (
          <FormControlLabel key={option} value={option} label={text} control={<Radio slotProps={{ input: { id: index ? undefined : id } }} />} />
        ))}
      </RadioGroup>
    </FormControl>
  );
}

// The day of a monthly schedule.
export function MonthDayField({ id, value, error, onChange }: { id: string; value: string; error?: string; onChange: (value: string) => void }) {
  return (
    <TextField id={id} select label={t.monthDay} value={value} onChange={(event) => onChange(event.target.value)} error={Boolean(error)} helperText={error} required slotProps={{ ...labelAbove, select: { native: true } }}>
      {DAYS.map((day) => <option key={day} value={String(day)}>{t.dayOption(day)}</option>)}
      <option value={LAST_DAY}>{t.lastDayOption}</option>
    </TextField>
  );
}

// How it ends: never, after a number, or on a date.
export function EndFields({ idPrefix, values, errors, today, onChange }: WhenFieldsProps) {
  return (
    <Stack spacing={2}>
      <RadioChoice id={`${idPrefix}-endType`} label={t.end} value={values.endType} options={t.ends} onChange={(endType) => onChange({ endType })} />
      {values.endType === ScheduleEndType.Count && (
        <TextField
          id={`${idPrefix}-endCount`}
          label={t.endCount}
          value={values.endCount}
          onChange={(event) => onChange({ endCount: event.target.value })}
          error={Boolean(errors.endCount)}
          helperText={errors.endCount ?? t.endCountHint}
          required
          slotProps={{ htmlInput: { inputMode: "numeric", maxLength: String(SCHEDULE_MAX_COUNT).length, autoComplete: "off" } }}
        />
      )}
      {values.endType === ScheduleEndType.Date && (
        <DateField id={`${idPrefix}-endDate`} label={t.endDate} value={values.endDate} error={errors.endDate} today={today} onChange={(endDate) => onChange({ endDate })} />
      )}
    </Stack>
  );
}

// "When" on every choice of Move money: now, on a date, or repeating (D54).
export default function WhenFields({ idPrefix, values, errors, today, onChange }: WhenFieldsProps) {
  const when = values.when ?? MoveWhen.Now;
  let more: ReactNode = null;
  if (when === MoveWhen.Date) {
    more = <DateField id={`${idPrefix}-date`} label={t.date} value={values.date ?? ""} error={errors.date} hint={t.dateHint} today={today} onChange={(date) => onChange({ date })} />;
  }
  if (when === MoveWhen.Repeating) {
    const frequency = values.frequency ?? ScheduleFrequency.Monthly;
    more = (
      <>
        <TextField
          id={`${idPrefix}-frequency`}
          select
          label={t.frequency}
          value={frequency}
          onChange={(event) => onChange({ frequency: event.target.value as ScheduleFrequency })}
          required
          slotProps={{ ...labelAbove, select: { native: true } }}
        >
          {Object.entries(t.frequencies).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </TextField>
        {frequency === ScheduleFrequency.Monthly && <MonthDayField id={`${idPrefix}-monthDay`} value={values.monthDay} error={errors.monthDay} onChange={(monthDay) => onChange({ monthDay })} />}
        <DateField id={`${idPrefix}-startDate`} label={t.startDate} value={values.startDate ?? ""} error={errors.startDate} hint={t.startHint} today={today} onChange={(startDate) => onChange({ startDate })} />
        <EndFields idPrefix={idPrefix} values={values} errors={errors} today={today} onChange={onChange} />
      </>
    );
  }
  return (
    <Stack spacing={3}>
      <RadioChoice id={`${idPrefix}-when`} label={t.when} value={when} options={t.whens} onChange={(next) => onChange({ when: next })} />
      {more}
    </Stack>
  );
}
