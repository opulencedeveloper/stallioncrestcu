"use client";

import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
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
import { FormEvent, useLayoutEffect } from "react";
import MemberPage from "@/components/dashboard/MemberPage";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import TransferSummary from "@/components/transfers/TransferSummary";
import { CERTIFICATE_LIMITS } from "@/constants/certificate";
import { ROUTES } from "@/constants/routes";
import { useHeadingFocus } from "@/hooks/useFlowSteps";
import { useOpenCertificate } from "@/hooks/useOpenCertificate";
import { accountNames } from "@/resources/accounts";
import { certificateContent as t } from "@/resources/certificates";
import { CertificateErrors } from "@/types/certificate";
import { formatLongDate } from "@/utils/date";
import { CertificateAction, FlowStep } from "@/utils/enum";
import { formatCents, formatRate } from "@/utils/money";

const ORDER: (keyof CertificateErrors)[] = ["fromAccountId", "amountCents", "toAccountId", "termsAccepted"];
const select = { select: true, required: true, slotProps: { inputLabel: { shrink: true }, select: { native: true } } };

// Open a certificate (D60; design.md, Phase 5B).
export default function OpenCertificatePage() {
  const flow = useOpenCertificate();
  const { step, open, form, errors, error, request, done, isLoading, balancesHidden } = flow;
  const hasErrors = Object.keys(errors).length > 0;
  const heading = useHeadingFocus(step, hasErrors);

  // To the first field that needs another look.
  useLayoutEffect(() => {
    const first = ORDER.find((name) => errors[name]);
    if (first) document.getElementById(`certificate-${first}`)?.focus();
  }, [errors]);

  const title = step === FlowStep.Review ? t.reviewTitle : step === FlowStep.Done ? t.doneTitle : t.detailsTitle;
  const nameOf = (account: { type: keyof typeof accountNames; maskedNumber: string }) => `${accountNames[account.type]} ${account.maskedNumber}`;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    flow.review();
  };

  return (
    <MemberPage>
      <Stack spacing={2}>
        {step === FlowStep.Details && <BackLink href={ROUTES.ACCOUNTS} label={t.allAccounts} />}
        <Typography id="certificate-title" ref={heading} tabIndex={-1} variant="h1" sx={{ "&:focus": { outline: "none" } }}>
          {title}
        </Typography>
        {(error || errors.form) && step !== FlowStep.Done && <Alert severity="error" role="alert" data-testid="certificate-error">{errors.form ?? error}</Alert>}

        {step === FlowStep.Details && !flow.accounts && (
          flow.loadError ? <LoadError message={flow.loadError} onRetry={flow.load} /> : (
            <Stack spacing={3} role="status" aria-label={t.loading} aria-busy="true" sx={{ maxWidth: 560 }}>
              <Skeleton variant="rounded" height={56} />
              <Skeleton variant="rounded" height={56} />
              <Skeleton variant="rounded" height={120} />
            </Stack>
          )
        )}

        {step === FlowStep.Details && flow.accounts && (
          <Stack spacing={3} sx={{ maxWidth: 560 }}>
            <Typography color="textSecondary">{t.detailsIntro}</Typography>
            {request?.isUnknown && (
              <Alert severity="warning" role="alert" data-testid="certificate-unknown">
                <AlertTitle>{t.unknownTitle}</AlertTitle>
                {t.unknownReview}
              </Alert>
            )}
            <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="certificate-title">
              <Stack spacing={3}>
                <TextField
                  id="certificate-amountCents"
                  label={t.amount}
                  value={form.amount}
                  onChange={(event) => flow.change({ amount: event.target.value })}
                  error={Boolean(errors.amountCents)}
                  helperText={errors.amountCents ?? t.amountHelp(formatCents(CERTIFICATE_LIMITS.minOpenCents), formatCents(CERTIFICATE_LIMITS.maxOpenCents))}
                  required
                  slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20 } }}
                />
                <TextField
                  id="certificate-fromAccountId"
                  label={t.from}
                  value={form.fromId}
                  onChange={(event) => flow.change({ fromId: event.target.value })}
                  error={Boolean(errors.fromAccountId)}
                  helperText={errors.fromAccountId}
                  {...select}
                >
                  {open.map((account) => (
                    <option key={account.id} value={account.id}>
                      {balancesHidden ? nameOf(account) : t.fromOption(nameOf(account), formatCents(account.availableCents))}
                    </option>
                  ))}
                </TextField>
                <FormControl component="fieldset">
                  <FormLabel component="legend">{t.atMaturity}</FormLabel>
                  <RadioGroup value={form.action} onChange={(event) => flow.change({ action: event.target.value as CertificateAction })}>
                    <FormControlLabel value={CertificateAction.Renew} label={t.renew} control={<Radio />} />
                    <FormControlLabel value={CertificateAction.Move} label={t.move} control={<Radio />} />
                  </RadioGroup>
                </FormControl>
                {form.action === CertificateAction.Move && (
                  <TextField
                    id="certificate-toAccountId"
                    label={t.moveTo}
                    value={form.toId}
                    onChange={(event) => flow.change({ toId: event.target.value })}
                    error={Boolean(errors.toAccountId)}
                    helperText={errors.toAccountId}
                    {...select}
                  >
                    {open.map((account) => (
                      <option key={account.id} value={account.id}>{nameOf(account)}</option>
                    ))}
                  </TextField>
                )}
                <Button type="submit" variant="contained" size="large" disabled={isLoading} data-testid="certificate-review">
                  {isLoading ? t.checking : t.review}
                </Button>
              </Stack>
            </Box>
          </Stack>
        )}

        {step === FlowStep.Review && request && (
          <Stack spacing={3} sx={{ maxWidth: 560 }}>
            {request.isUnknown ? (
              <Alert severity="warning" role="alert" data-testid="certificate-unknown">
                <AlertTitle>{t.unknownTitle}</AlertTitle>
                {t.unknownReview}
              </Alert>
            ) : (
              <Typography color="textSecondary">{t.reviewIntro}</Typography>
            )}
            <TransferSummary
              rows={[
                [t.rows.from, nameOf(request.from)],
                [t.rows.amount, <Amount key="amount" cents={request.amountCents} />],
                [t.rows.rate, <span key="rate" data-testid="certificate-rate">{formatRate(request.quote.rateBps)}</span>],
                [t.rows.apy, <span key="apy" data-testid="certificate-apy">{formatRate(request.quote.apyBps)}</span>],
                [t.rows.term, t.rows.termValue(request.quote.termMonths)],
                [t.rows.matures, formatLongDate(request.quote.maturesOn)],
                [t.rows.atMaturity, t.choiceWords(request.action, request.to && nameOf(request.to))],
              ]}
            />
            <Stack component="section" spacing={1} aria-label={t.rows.penalty}>
              <Typography data-testid="certificate-penalty">
                <Box component="strong">{t.rows.penalty}:</Box> {t.penaltyWords(request.quote.penaltyDays, formatCents(request.quote.penaltyCents ?? 0))}.
              </Typography>
              {t.disclosures(request.quote.graceDays).map((line) => (
                <Typography key={line} variant="body2">{line}</Typography>
              ))}
            </Stack>
            <FormControl error={Boolean(errors.termsAccepted)} required>
              <FormControlLabel
                control={<Checkbox id="certificate-termsAccepted" checked={form.termsAccepted} onChange={(event) => flow.change({ termsAccepted: event.target.checked })} slotProps={{ input: { "aria-describedby": errors.termsAccepted ? "certificate-terms-error" : undefined } }} />}
                label={t.termsCheck}
              />
              {errors.termsAccepted && <FormHelperText id="certificate-terms-error">{errors.termsAccepted}</FormHelperText>}
              <Link href={ROUTES.CERTIFICATE_TERMS} target="_blank" rel="noopener" sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, alignSelf: "flex-start" }}>
                {t.termsLink}
              </Link>
            </FormControl>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Button variant="contained" size="large" onClick={flow.send} disabled={isLoading} data-testid="certificate-open">
                {isLoading ? t.opening : request.isUnknown ? t.tryAgain : t.openButton}
              </Button>
              <Button variant="text" size="large" onClick={flow.changeDetails} disabled={isLoading}>
                {t.change}
              </Button>
            </Stack>
          </Stack>
        )}

        {step === FlowStep.Done && done && (
          <Stack spacing={3} sx={{ maxWidth: 560 }}>
            <Alert severity="success" role="status" data-testid="certificate-done">{t.doneBody(formatLongDate(done.maturesOn))}</Alert>
            <TransferSummary
              rows={[
                [t.rows.amount, <Amount key="amount" cents={done.startingBalanceCents} />],
                [t.rows.rate, formatRate(done.rateBps)],
                [t.rows.apy, formatRate(done.apyBps)],
                [t.rows.matures, formatLongDate(done.maturesOn)],
                [t.rows.atMaturity, t.choiceWords(done.choice.action, done.choice.toAccount && nameOf(done.choice.toAccount))],
              ]}
            />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Button variant="contained" size="large" href={ROUTES.ACCOUNT(done.id)}>{t.viewCertificate}</Button>
              <Button variant="outlined" size="large" href={ROUTES.ACCOUNTS}>{t.allAccounts}</Button>
            </Stack>
          </Stack>
        )}
      </Stack>
    </MemberPage>
  );
}
