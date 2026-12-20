"use client";

import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import FormControl from "@mui/material/FormControl";
import FormControlLabel from "@mui/material/FormControlLabel";
import FormHelperText from "@mui/material/FormHelperText";
import FormLabel from "@mui/material/FormLabel";
import Link from "@mui/material/Link";
import Radio from "@mui/material/Radio";
import RadioGroup from "@mui/material/RadioGroup";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useSearchParams } from "next/navigation";
import { FormEvent, ReactNode, useCallback, useEffect, useLayoutEffect, useState } from "react";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import NoteField from "@/components/shared/NoteField";
import TransferSummary from "@/components/transfers/TransferSummary";
import { DISPUTE_API, DISPUTE_RULES } from "@/constants/disputes";
import { ROUTES } from "@/constants/routes";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useFlowSteps, useHeadingFocus } from "@/hooks/useFlowSteps";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { disputeFormContent as t, disputeReasonNames } from "@/resources/disputes";
import { DisputeErrors, DisputeForm, DisputeQuote, DisputeTransactionPageProps, MemberDispute } from "@/types/dispute";
import { formatDate } from "@/utils/date";
import { DisputeReason, FlowStep } from "@/utils/enum";
import { centsToInput, formatCents, parseDollarsToCents } from "@/utils/money";

const ORDER: (keyof DisputeErrors)[] = ["reason", "amountCents", "description"];
const SAYS_NOTHING = [401, 403, 429];

interface Sending {
  key: string;
  details: string;
  amountCents: number;
  isUnknown: boolean;
}

// The API's refusals, next to their field when they name one.
function errorsFrom(description: string, data: unknown): DisputeErrors {
  const list = Array.isArray(data) ? (data as { field: string; message: string }[]) : [{ field: (data as { field?: string } | null)?.field ?? "form", message: description }];
  const errors: DisputeErrors = {};
  for (const { field, message } of list) {
    const name = (ORDER as string[]).includes(field) ? (field as keyof DisputeErrors) : "form";
    errors[name] ??= message;
  }
  return errors;
}

// Dispute this transaction (D76; design.md, Phase 6B): details, review,
// done, with the Phase 3 rules (Back, reload, errors under their field,
// double presses, lost answers and keys). One key per set of details; a
// lost answer is tried again with the same key, so it is submitted once.
export default function DisputeTransactionPage({ accountId }: DisputeTransactionPageProps) {
  const reference = useSearchParams().get("reference") ?? "";
  const loading = useHttp();
  const { sendHttpRequest: ask } = loading;
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [quote, setQuote] = useState<DisputeQuote | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [form, setForm] = useState<DisputeForm>({ reason: "", amount: "", description: "" });
  const [errors, setErrors] = useState<DisputeErrors>({});
  const [sending, setSending] = useState<Sending | null>(null);
  const [done, setDone] = useState<MemberDispute | null>(null);
  const flow = useFlowSteps(Boolean(sending), Boolean(done));
  const { step, go, once, isOpen } = flow;
  const hasErrors = Object.keys(errors).length > 0;
  const heading = useHeadingFocus(step, hasErrors);

  const load = useCallback(() => {
    // No reference: nothing to ask for; the page says not found.
    if (!reference) return;
    ask({
      requestConfig: { url: DISPUTE_API.QUOTE(accountId, reference), method: "GET" },
      successRes: (res) => {
        const found = res.data.data as DisputeQuote;
        setQuote(found);
        // The whole amount by default.
        setForm((before) => (before.amount ? before : { ...before, amount: centsToInput(found.maxCents) }));
      },
      errorRes: ({ status }) => {
        if (status !== 404 && status !== 400) return;
        setIsMissing(true);
        return false;
      },
    });
  }, [accountId, ask, reference]);

  useEffect(() => {
    load();
  }, [load]);

  // To the first field that needs another look.
  useLayoutEffect(() => {
    const first = ORDER.find((name) => errors[name]);
    if (first) document.getElementById(`dispute-${first}`)?.focus();
  }, [errors]);

  if (isMissing || !reference) return <NotFoundMessage />;

  const change = (next: Partial<DisputeForm>) => setForm((before) => ({ ...before, ...next }));

  const review = (event: FormEvent) => {
    event.preventDefault();
    if (!quote) return;
    setError(null);
    const amountCents = parseDollarsToCents(form.amount);
    const found: DisputeErrors = {};
    if (!form.reason) found.reason = t.chooseReason;
    if (amountCents === null || amountCents < 1) found.amountCents = t.amountError;
    else if (amountCents > quote.maxCents) found.amountCents = t.amountTooLarge(formatCents(quote.maxCents));
    if (!form.description.trim()) found.description = t.descriptionNeeded;
    setErrors(found);
    if (Object.keys(found).length) return;
    const details = JSON.stringify([form.reason, amountCents, form.description.trim()]);
    // The same details keep their key: a lost answer can't submit twice.
    setSending((before) => (before?.details === details ? before : { key: crypto.randomUUID(), details, amountCents: amountCents!, isUnknown: false }));
    go(FlowStep.Review);
  };

  const send = () =>
    once(async () => {
      if (!sending || !quote) return;
      setErrors({});
      const unknown = () => {
        setSending((before) => before && { ...before, isUnknown: true });
        return false;
      };
      await sendHttpRequest({
        requestConfig: {
          url: DISPUTE_API.SUBMIT,
          method: "POST",
          headers: { [IDEMPOTENCY_HEADER]: sending.key },
          body: { accountId, reference: quote.transaction.reference, reason: form.reason, amountCents: sending.amountCents, description: form.description.trim() },
        },
        successRes: (res) => {
          if (!isOpen.current) return;
          setDone((res.data.data as { dispute: MemberDispute }).dispute);
          setSending(null);
          // In place of the review, so Back can't open it again.
          go(FlowStep.Done, "replaceState");
        },
        noAnswer: unknown,
        errorRes: ({ status, data }) => {
          if (status >= 500) return unknown();
          if (SAYS_NOTHING.includes(status)) return;
          // A clear no: nothing was submitted under this key.
          setSending(null);
          if (!isOpen.current) return false;
          setErrors(errorsFrom(data.description, data.data));
          setError(null);
          flow.backToDetails();
          // Whether it can still be disputed may have changed.
          load();
          return false;
        },
      });
    });

  const title = step === FlowStep.Review ? t.reviewTitle : step === FlowStep.Done ? t.doneTitle : t.title;
  const accountName = quote ? `${accountNames[quote.account.type]} ${quote.account.maskedNumber}` : "";
  const transactionRows: [string, ReactNode][] = quote
    ? [
        [t.rows.date, formatDate(quote.transaction.date)],
        [t.rows.description, quote.transaction.text],
        [t.rows.amount, <Amount key="amount" cents={quote.transaction.amountCents} />],
        [t.rows.account, <span key="account" className="tabular">{accountName}</span>],
      ]
    : [];

  return (
    <MemberPage>
      <Stack spacing={2}>
        {step === FlowStep.Details && <BackLink href={ROUTES.ACCOUNT(accountId)} label={t.back} />}
        <Typography id="dispute-title" ref={heading} tabIndex={-1} variant="h1" sx={{ "&:focus": { outline: "none" } }}>
          {title}
        </Typography>
        {(error || errors.form) && step !== FlowStep.Done && <Alert severity="error" role="alert" data-testid="dispute-error">{errors.form ?? error}</Alert>}

        {step === FlowStep.Details && !quote && (loading.error ? <LoadError message={loading.error} onRetry={load} /> : <Skeleton variant="rounded" height={320} role="status" aria-label={t.loading} sx={{ maxWidth: 560 }} />)}

        {step === FlowStep.Details && quote && (
          <Stack spacing={3} sx={{ maxWidth: 560 }}>
            <Box component="section" aria-labelledby="dispute-transaction-title">
              <Typography id="dispute-transaction-title" variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5 }}>{t.transaction}</Typography>
              <TransferSummary rows={transactionRows} />
            </Box>
            {!quote.disputable && (
              <Alert severity="info" role="status" data-testid="dispute-not-possible">
                <AlertTitle>{t.cantTitle}</AlertTitle>
                <Stack spacing={1}>
                  <span data-testid="dispute-why">{quote.dispute ? t.already : quote.why}</span>
                  {quote.dispute && (
                    <Link href={ROUTES.DISPUTE(quote.dispute.id)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48 }}>{t.seeDispute}</Link>
                  )}
                </Stack>
              </Alert>
            )}
            {quote.disputable && (
              <>
                <Typography color="textSecondary">{t.intro}</Typography>
                {sending?.isUnknown && (
                  <Alert severity="warning" role="alert" data-testid="dispute-unknown">
                    <AlertTitle>{t.unknownTitle}</AlertTitle>
                    {t.unknownReview}
                  </Alert>
                )}
                <Box component="form" method="post" noValidate onSubmit={review} aria-labelledby="dispute-title">
                  <Stack spacing={3}>
                    <FormControl error={Boolean(errors.reason)} required>
                      <FormLabel id="dispute-reason-label">{t.reason}</FormLabel>
                      <RadioGroup aria-labelledby="dispute-reason-label" name="reason" value={form.reason} onChange={(event) => change({ reason: event.target.value as DisputeReason })}>
                        {Object.values(DisputeReason).map((each, index) => (
                          <FormControlLabel
                            key={each}
                            value={each}
                            control={<Radio id={index === 0 ? "dispute-reason" : undefined} slotProps={{ input: { "aria-describedby": errors.reason ? "dispute-reason-error" : undefined } }} />}
                            label={disputeReasonNames[each]}
                            sx={{ minHeight: 48, mr: 0 }}
                          />
                        ))}
                      </RadioGroup>
                      {errors.reason && <FormHelperText id="dispute-reason-error">{errors.reason}</FormHelperText>}
                    </FormControl>
                    <TextField
                      id="dispute-amountCents"
                      label={t.amount}
                      value={form.amount}
                      onChange={(event) => change({ amount: event.target.value })}
                      error={Boolean(errors.amountCents)}
                      helperText={errors.amountCents ?? t.upTo(formatCents(quote.maxCents))}
                      required
                      slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20, "data-testid": "dispute-amount" } }}
                    />
                    <NoteField
                      id="dispute-description"
                      label={t.description}
                      value={form.description}
                      onChange={(event) => change({ description: event.target.value })}
                      error={Boolean(errors.description)}
                      helperText={errors.description ?? t.descriptionHelp}
                      required
                      maxLength={DISPUTE_RULES.MAX_DESCRIPTION_LENGTH}
                      minRows={3}
                      testId="dispute-description"
                    />
                    <Button type="submit" variant="contained" size="large" data-testid="dispute-review">{t.review}</Button>
                  </Stack>
                </Box>
              </>
            )}
          </Stack>
        )}

        {step === FlowStep.Review && sending && quote && (
          <Stack spacing={3} sx={{ maxWidth: 560 }}>
            {sending.isUnknown ? (
              <Alert severity="warning" role="alert" data-testid="dispute-unknown">
                <AlertTitle>{t.unknownTitle}</AlertTitle>
                {t.unknownReview}
              </Alert>
            ) : (
              <Typography color="textSecondary">{t.reviewIntro}</Typography>
            )}
            <TransferSummary
              rows={[
                ...transactionRows,
                [t.rows.reason, form.reason && disputeReasonNames[form.reason]],
                [t.rows.disputed, <Amount key="disputed" cents={sending.amountCents} />],
                [t.rows.told, <span key="told" style={{ whiteSpace: "pre-wrap" }}>{form.description.trim()}</span>],
              ]}
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Button variant="contained" size="large" onClick={send} disabled={isLoading} data-testid="dispute-submit">
                {isLoading ? t.submitting : sending.isUnknown ? t.tryAgain : t.submit}
              </Button>
              <Button variant="text" size="large" onClick={flow.backToDetails} disabled={isLoading}>{t.change}</Button>
            </Stack>
          </Stack>
        )}

        {step === FlowStep.Done && done && (
          <Stack spacing={3} sx={{ maxWidth: 560 }}>
            <Alert severity="success" role="status" data-testid="dispute-done">{t.done(done.reference)}</Alert>
            <TransferSummary
              rows={[
                [t.rows.reference, <span key="reference" className="tabular" data-testid="dispute-reference">{done.reference}</span>],
                [t.rows.description, done.transaction.text],
                [t.rows.disputed, <Amount key="amount" cents={done.amountCents} />],
              ]}
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Button variant="contained" size="large" href={ROUTES.DISPUTE(done.id)}>{t.viewDispute}</Button>
              <Button variant="outlined" size="large" href={ROUTES.DISPUTES}>{t.allDisputes}</Button>
            </Stack>
          </Stack>
        )}
      </Stack>
    </MemberPage>
  );
}
