"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useRef, useState } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import DetailList from "@/components/membership/DetailList";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import FocusedError from "@/components/shared/FocusedError";
import LoadError from "@/components/shared/LoadError";
import ExternalTiming from "@/components/transfers/ExternalTiming";
import { ROUTES } from "@/constants/routes";
import { IDEMPOTENCY_HEADER, INTERNATIONAL_LIMITS, MAX_FOREIGN_BANK_NAME, MAX_RECIPIENT_NAME, TRANSFER_API } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { useAccounts } from "@/hooks/useAccounts";
import { useFlowSteps, useHeadingFocus } from "@/hooks/useFlowSteps";
import { useFocusFirstError } from "@/hooks/useFocusFirstError";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { moveMoneyContent } from "@/resources/transfers";
import { internationalContent as t } from "@/resources/international";
import { InternationalErrors, InternationalForm, InternationalOptions, Transfer, TransferSchedule } from "@/types/transfer";
import { formatDate } from "@/utils/date";
import { AccountStatus, AccountType, FlowStep, TransferKind } from "@/utils/enum";
import { fieldErrorsFrom } from "@/utils/form";
import { formatForeign, maskIban, recipientAccountOf, recipientAmountMinor, swiftOf } from "@/utils/international";
import { formatCents, parseDollarsToCents } from "@/utils/money";

const EMPTY: InternationalForm = { fromId: "", country: "", bankName: "", swift: "", recipientName: "", iban: "", amount: "" };
const labelAbove = { inputLabel: { shrink: true } };
const MOVABLE = [AccountType.Checking, AccountType.Savings];

// Money abroad (owner, 2026-12-25): the details, typed by the member, then
// a review with the rate and the dates, then done. The server checks all of
// it again; the IBAN is never shown whole after the form.
export default function InternationalTransferPage() {
  const { data: options, error: loadError, load } = useAccountData<InternationalOptions>(TRANSFER_API.INTERNATIONAL_OPTIONS);
  const { data: schedule } = useAccountData<TransferSchedule>(TRANSFER_API.SCHEDULE);
  const { accounts, balancesHidden, error: accountsError, load: loadAccounts } = useAccounts();
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<InternationalErrors>({});
  const [done, setDone] = useState<Transfer | null>(null);
  const [isReady, setIsReady] = useState(false);
  // One key per set of details (D39): the same ones keep it.
  const sent = useRef<{ details: string; key: string } | null>(null);
  const { step, go, backToDetails, once } = useFlowSteps(isReady, Boolean(done));
  const heading = useHeadingFocus(step, Object.keys(errors).length > 0);
  const formRef = useFocusFirstError(errors);

  const from = (accounts ?? []).filter(({ type, status }) => MOVABLE.includes(type) && status === AccountStatus.Open);
  const chosen = from.find(({ id }) => id === form.fromId);
  const country = options?.countries.find(({ code }) => code === form.country) ?? null;
  const cents = parseDollarsToCents(form.amount);
  const rateMicros = country ? Math.round(Number(country.rate) * 1_000_000) : 0;
  const gets = country && cents ? recipientAmountMinor(cents, rateMicros) : null;
  const iban = country ? recipientAccountOf(form.iban, country) : null;
  // China has no IBANs: its recipients give an account number.
  const byNumber = country?.ibanLength === null;
  const swift = country ? swiftOf(form.swift, country.code) : null;

  const change = (next: Partial<InternationalForm>) => setForm((current) => ({ ...current, ...next }));

  // What the browser checks before the review.
  const check = (): InternationalErrors => {
    const found: InternationalErrors = {};
    if (!chosen) found.fromId = t.errors.from;
    if (!country) found.country = t.errors.country;
    if (!form.bankName.trim()) found.bankName = t.errors.bankName;
    if (!swift) found.swift = t.errors.swift;
    if (!form.recipientName.trim()) found.recipientName = t.errors.recipientName;
    if (!iban) found.iban = byNumber ? t.errors.accountNumber : t.errors.iban;
    if (!cents) found.amount = t.errors.amount;
    else if (cents > INTERNATIONAL_LIMITS.perTransferCents) found.amount = t.errors.overTransfer;
    else if (options && cents > options.leftTodayCents) found.amount = t.errors.overDay;
    else if (chosen && cents > chosen.availableCents) found.amount = t.errors.notEnough(chosen.availableCents);
    return found;
  };

  const send = () => {
    const body = { accountId: form.fromId, country: form.country, bankName: form.bankName.trim(), swift, recipientName: form.recipientName.trim(), iban, amountCents: cents };
    const details = JSON.stringify(body);
    if (sent.current?.details !== details) sent.current = { details, key: crypto.randomUUID() };
    const { key } = sent.current;
    return once(() =>
      sendHttpRequest({
        requestConfig: { url: TRANSFER_API.INTERNATIONAL, method: "POST", headers: { [IDEMPOTENCY_HEADER]: key }, body },
        // In place of the review, so Back doesn't send it again.
        successRes: (res) => {
          setDone((res.data.data as { transfer: Transfer }).transfer);
          loadAccounts();
          go(FlowStep.Done, "replaceState");
        },
        errorRes: (res) => {
          const refused = fieldErrorsFrom(res);
          // A clear no: a new key for the next try.
          sent.current = null;
          if (!Object.keys(refused).length) return;
          backToDetails();
          setErrors(refused as InternationalErrors);
          return false;
        },
        noAnswer: () => {
          // The same key again: the server sends it at most once.
          setError(t.unknown);
          return false;
        },
      }),
    );
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (step === FlowStep.Review) return void send();
    const found = check();
    setErrors(found);
    if (Object.keys(found).length) return;
    setError(null);
    setIsReady(true);
    go(FlowStep.Review);
  };

  const field = (name: keyof InternationalForm, label: string, hint?: string) => ({
    id: `abroad-${name}`,
    label,
    value: form[name],
    onChange: ({ target }: { target: { value: string } }) => change({ [name]: target.value }),
    error: Boolean(errors[name]),
    helperText: errors[name] ?? hint,
    required: true,
  });
  const select = { select: true, slotProps: { ...labelAbove, select: { native: true } } };

  const title = step === FlowStep.Review ? t.reviewTitle : step === FlowStep.Done ? t.doneTitle : t.title;
  const failedToLoad = loadError ?? accountsError;
  const isLoaded = options && accounts;

  return (
    <MemberPage>
      <Stack spacing={1}>
        {step === FlowStep.Details && <BackLink href={ROUTES.MOVE_MONEY} label={moveMoneyContent.otherKind} />}
        <Typography ref={heading} variant="h1" tabIndex={-1}>{title}</Typography>
        {step !== FlowStep.Done && <Typography color="textSecondary">{step === FlowStep.Review ? t.reviewIntro : t.intro}</Typography>}
      </Stack>
      {failedToLoad && <LoadError message={failedToLoad} onRetry={load} />}
      {!isLoaded && !failedToLoad && <RowsSkeleton label={t.loading} />}

      {isLoaded && step !== FlowStep.Done && (
        <Box ref={formRef} component="form" method="post" noValidate onSubmit={onSubmit} sx={{ maxWidth: 560 }}>
          {error && <FocusedError testId="abroad-error">{error}</FocusedError>}
          {step === FlowStep.Details && (
            <Stack spacing={3}>
              <div>
                <TextField {...field("fromId", t.from)} {...select} fullWidth>
                  <option value="">{t.chooseFrom}</option>
                  {from.map(({ id, type, maskedNumber }) => <option key={id} value={id}>{`${accountNames[type]} ${maskedNumber}`}</option>)}
                </TextField>
                {chosen && (
                  <Typography variant="body2" color="textSecondary" data-testid="abroad-available" sx={{ mt: 1, px: 1.75 }}>
                    {moveMoneyContent.available}: <Amount cents={chosen.availableCents} hidden={balancesHidden} />
                  </Typography>
                )}
              </div>
              <TextField {...field("country", t.country)} {...select} fullWidth>
                <option value="">{t.chooseCountry}</option>
                {options.countries.map(({ code, name, currency }) => <option key={code} value={code}>{`${name} (${currency})`}</option>)}
              </TextField>
              <TextField {...field("bankName", t.bankName, t.bankNameHint)} slotProps={{ ...labelAbove, htmlInput: { maxLength: MAX_FOREIGN_BANK_NAME, autoComplete: "off" } }} />
              <TextField {...field("swift", t.swift, t.swiftHint)} slotProps={{ ...labelAbove, htmlInput: { maxLength: 14, autoComplete: "off", autoCapitalize: "characters", spellCheck: false } }} />
              <TextField {...field("recipientName", t.recipientName, t.recipientNameHint)} slotProps={{ ...labelAbove, htmlInput: { maxLength: MAX_RECIPIENT_NAME, autoComplete: "off" } }} />
              <TextField {...field("iban", byNumber ? t.accountNumber : t.iban, byNumber ? t.accountNumberHint : t.ibanHint(country?.ibanLength ?? null))} slotProps={{ ...labelAbove, htmlInput: { maxLength: 42, autoComplete: "off", autoCapitalize: "characters", spellCheck: false, ...(byNumber && { inputMode: "numeric" }) } }} />
              <div>
                <TextField {...field("amount", t.amount, t.amountHint)} slotProps={{ ...labelAbove, htmlInput: { inputMode: "decimal", autoComplete: "off" } }} />
                {country && (
                  <Box role="status" data-testid="abroad-quote" sx={{ mt: 1, px: 1.75 }}>
                    <Typography variant="body2" color="textSecondary">{t.rate(country.currency, country.rate)}</Typography>
                    {gets !== null && <Typography sx={{ fontWeight: 600 }}>{`${t.recipientGets}: ${formatForeign(gets, country.currency)}`}</Typography>}
                    <Typography variant="body2" color="textSecondary">{`${t.fee}: ${t.noFee}`}</Typography>
                  </Box>
                )}
              </div>
              <Button type="submit" variant="contained" size="large">{t.review}</Button>
            </Stack>
          )}
          {step === FlowStep.Review && chosen && country && cents && iban && swift && (
            <Stack spacing={3} data-testid="abroad-review">
              <DetailList
                rows={[
                  { label: t.rows.from, value: `${accountNames[chosen.type]} ${chosen.maskedNumber}` },
                  { label: t.rows.to, value: form.recipientName.trim() },
                  { label: t.rows.bank, value: form.bankName.trim() },
                  { label: t.rows.swift, value: swift },
                  { label: byNumber ? t.rows.accountNumber : t.rows.iban, value: maskIban(iban) },
                  { label: t.rows.country, value: country.name },
                  { label: t.rows.amount, value: <Amount cents={cents} /> },
                  { label: t.rows.rate, value: t.rate(country.currency, country.rate) },
                  { label: t.rows.recipientGets, value: formatForeign(gets!, country.currency) },
                  { label: t.rows.fee, value: t.noFee },
                  ...(schedule ? [{ label: t.rows.leaves, value: formatDate(schedule.businessDate) }, { label: t.rows.arrives, value: formatDate(schedule.settlesOn) }] : []),
                ]}
              />
              {schedule && <ExternalTiming direction={TransferKind.International} dates={{ ...schedule, availableOn: null }} />}
              <Stack direction={{ xs: "column-reverse", sm: "row" }} spacing={1.5}>
                <Button variant="text" size="large" onClick={backToDetails} disabled={isLoading}>{t.change}</Button>
                <Button type="submit" variant="contained" size="large" disabled={isLoading}>{isLoading ? t.sending : t.send(formatCents(cents))}</Button>
              </Stack>
            </Stack>
          )}
        </Box>
      )}

      {step === FlowStep.Done && done && (
        <Stack spacing={3} sx={{ maxWidth: 560 }} data-testid="abroad-done">
          <Alert severity="success" role="status">{t.doneBody}</Alert>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <Button variant="contained" size="large" href={ROUTES.TRANSFER(done.reference)}>{t.viewTransfer}</Button>
            <Button
              variant="outlined"
              size="large"
              onClick={() => {
                setForm(EMPTY);
                setDone(null);
                setIsReady(false);
                sent.current = null;
                load();
                go(FlowStep.Details, "replaceState");
              }}
            >
              {t.another}
            </Button>
          </Stack>
        </Stack>
      )}
    </MemberPage>
  );
}
