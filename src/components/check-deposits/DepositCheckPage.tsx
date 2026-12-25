"use client";

import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useLayoutEffect, useRef } from "react";
import CheckView from "@/components/check-deposits/CheckView";
import GetCheck from "@/components/check-deposits/GetCheck";
import MemberPage from "@/components/dashboard/MemberPage";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import TransferSummary from "@/components/transfers/TransferSummary";
import { ROUTES } from "@/constants/routes";
import { useDepositCheck } from "@/hooks/useDepositCheck";
import { useHeadingFocus } from "@/hooks/useFlowSteps";
import { accountNames } from "@/resources/accounts";
import { depositContent as t } from "@/resources/check-deposits";
import { DepositErrors } from "@/types/check-deposit";
import { FlowStep } from "@/utils/enum";
import { isNoLimit } from "@/constants/limits";
import { formatCents } from "@/utils/money";

const ORDER: (keyof DepositErrors)[] = ["accountId", "amountCents"];

// Deposit a check the app makes for the member, drawn in the page: nothing
// is ever uploaded (D101; design.md §14.3).
export default function DepositCheckPage() {
  const flow = useDepositCheck();
  const { step, open, form, errors, error, request, done, isLoading, limits } = flow;
  const hasErrors = Object.keys(errors).filter((name) => errors[name as keyof DepositErrors]).length > 0;
  const heading = useHeadingFocus(step, hasErrors);
  // Getting a check or going back to choose one: its heading is next.
  const checkTitle = useRef<HTMLHeadingElement>(null);
  const checkId = flow.check?.id ?? null;
  const shownId = useRef(checkId);
  useLayoutEffect(() => {
    if (shownId.current === checkId) return;
    shownId.current = checkId;
    checkTitle.current?.focus();
  }, [checkId]);

  useLayoutEffect(() => {
    const first = ORDER.find((name) => errors[name]);
    if (first) document.getElementById(`deposit-${first}`)?.focus();
  }, [errors]);

  const title = step === FlowStep.Review ? t.reviewTitle : step === FlowStep.Done ? t.doneTitle : t.title;
  const nameOf = (account: { type: keyof typeof accountNames; maskedNumber: string }) => `${accountNames[account.type]} ${account.maskedNumber}`;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    flow.review();
  };

  return (
    <MemberPage>
      <Stack spacing={2}>
        {step === FlowStep.Details && <BackLink href={ROUTES.MOVE_MONEY} label={t.moveMoney} />}
        <Typography id="deposit-title" ref={heading} tabIndex={-1} variant="h1" sx={{ "&:focus": { outline: "none" } }}>
          {title}
        </Typography>
        {(error || errors.form) && step !== FlowStep.Done && <Alert severity="error" role="alert" data-testid="deposit-error">{errors.form ?? error}</Alert>}

        {step === FlowStep.Details && (
          <Stack spacing={3} sx={{ maxWidth: 840 }}>
            <Typography color="textSecondary">{t.intro}</Typography>
            {flow.check ? (
              <Stack component="section" spacing={2} aria-labelledby="check-title">
                <Typography id="check-title" ref={checkTitle} tabIndex={-1} variant="h2" sx={{ fontSize: "1.25rem", "&:focus": { outline: "none" } }}>{t.yourCheck}</Typography>
                <CheckView check={flow.check} />
                <Button variant="text" onClick={flow.changeCheck} disabled={isLoading} sx={{ alignSelf: "flex-start" }}>{t.useAnother}</Button>
              </Stack>
            ) : (
              <GetCheck titleRef={checkTitle} waiting={flow.waiting} isLoading={flow.isGetting} error={flow.checkError} onGet={flow.getCheck} onChoose={flow.chooseCheck} />
            )}

            {request?.isUnknown && (
              <Alert severity="warning" role="alert" data-testid="deposit-unknown">
                <AlertTitle>{t.unknownTitle}</AlertTitle>
                {t.unknownReview}
              </Alert>
            )}
            {!flow.accounts && (flow.loadError ? <LoadError message={flow.loadError} onRetry={flow.load} /> : <Skeleton variant="rounded" height={240} role="status" aria-label={t.loading} />)}
            {flow.accounts && flow.check && (
              <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="deposit-title">
                <Stack spacing={3}>
                  <TextField
                    id="deposit-accountId"
                    label={t.account}
                    value={form.accountId}
                    onChange={(event) => flow.change({ accountId: event.target.value })}
                    error={Boolean(errors.accountId)}
                    helperText={errors.accountId}
                    select
                    required
                    slotProps={{ inputLabel: { shrink: true }, select: { native: true } }}
                  >
                    {open.map((account) => (
                      <option key={account.id} value={account.id}>{nameOf(account)}</option>
                    ))}
                  </TextField>
                  <TextField
                    id="deposit-amountCents"
                    label={t.amount}
                    value={form.amount}
                    onChange={(event) => flow.change({ amount: event.target.value })}
                    error={Boolean(errors.amountCents)}
                    helperText={errors.amountCents ?? (limits ? (isNoLimit(limits.perCheckCents) ? t.anyAmount : t.limits(formatCents(limits.perCheckCents), formatCents(limits.perDayCents), formatCents(limits.leftTodayCents))) : undefined)}
                    required
                    slotProps={{ inputLabel: { shrink: true }, htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20 } }}
                  />
                  <Button type="submit" variant="contained" size="large" disabled={isLoading} data-testid="deposit-review">
                    {t.review}
                  </Button>
                </Stack>
              </Box>
            )}
            <Button variant="text" href={ROUTES.CHECK_DEPOSITS} sx={{ alignSelf: "flex-start" }}>{t.yourDeposits}</Button>
          </Stack>
        )}

        {step === FlowStep.Review && request && (
          <Stack spacing={3} sx={{ maxWidth: 560 }}>
            {request.isUnknown ? (
              <Alert severity="warning" role="alert" data-testid="deposit-unknown">
                <AlertTitle>{t.unknownTitle}</AlertTitle>
                {t.unknownReview}
              </Alert>
            ) : (
              <Typography color="textSecondary">{t.reviewIntro}</Typography>
            )}
            <TransferSummary
              rows={[
                [t.rows.account, nameOf(request.account)],
                [t.rows.amount, <Amount key="amount" cents={request.amountCents} />],
                [t.rows.check, t.rows.checkNumber(request.check.number)],
              ]}
            />
            <Typography variant="body2" color="textSecondary">{t.doneBody}</Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Button variant="contained" size="large" onClick={flow.send} disabled={isLoading} data-testid="deposit-submit">
                {isLoading ? t.submitting : request.isUnknown ? t.tryAgain : t.submit}
              </Button>
              <Button variant="text" size="large" onClick={flow.changeDetails} disabled={isLoading}>{t.change}</Button>
            </Stack>
          </Stack>
        )}

        {step === FlowStep.Done && done && (
          <Stack spacing={3} sx={{ maxWidth: 560 }}>
            <Alert severity="success" role="status" data-testid="deposit-done">{t.doneBody}</Alert>
            <TransferSummary
              rows={[
                [t.rows.account, nameOf(done.account)],
                [t.rows.amount, <Amount key="amount" cents={done.amountCents} />],
              ]}
            />
            <Stack direction={{ xs: "column", sm: "row" }} useFlexGap spacing={2} sx={{ flexWrap: "wrap" }}>
              <Button variant="contained" size="large" href={ROUTES.CHECK_DEPOSIT(done.id)}>{t.viewDeposit}</Button>
              <Button variant="outlined" size="large" href={ROUTES.DEPOSIT_CHECK}>{t.another}</Button>
            </Stack>
          </Stack>
        )}
      </Stack>
    </MemberPage>
  );
}
