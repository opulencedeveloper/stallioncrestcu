"use client";

import DownloadRounded from "@mui/icons-material/DownloadRounded";
import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useLayoutEffect, useState } from "react";
import PhotoField from "@/components/check-deposits/PhotoField";
import MemberPage from "@/components/dashboard/MemberPage";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import TransferSummary from "@/components/transfers/TransferSummary";
import { CHECK_LIMITS, sampleCheckHref } from "@/constants/check-deposit";
import { ROUTES } from "@/constants/routes";
import { useDepositCheck } from "@/hooks/useDepositCheck";
import { useHeadingFocus } from "@/hooks/useFlowSteps";
import { accountNames } from "@/resources/accounts";
import { depositContent as t } from "@/resources/check-deposits";
import { DepositErrors } from "@/types/check-deposit";
import { CheckImageSide, FlowStep } from "@/utils/enum";
import { formatCents, parseDollarsToCents } from "@/utils/money";

const ORDER: (keyof DepositErrors)[] = ["accountId", "amountCents", "frontImageId", "backImageId"];
const SIDES = [CheckImageSide.Front, CheckImageSide.Back];

// Deposit a check with the server-made sample check (D63; design.md,
// Phase 5B).
export default function DepositCheckPage() {
  const flow = useDepositCheck();
  const { step, open, form, errors, error, request, done, isLoading, limits } = flow;
  const [sampleAmount, setSampleAmount] = useState("125.00");
  const hasErrors = Object.keys(errors).filter((name) => errors[name as keyof DepositErrors]).length > 0;
  const heading = useHeadingFocus(step, hasErrors);
  const sampleCents = parseDollarsToCents(sampleAmount);
  const sampleOk = sampleCents !== null && sampleCents > 0 && sampleCents <= CHECK_LIMITS.perCheckCents;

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
          <Stack spacing={3} sx={{ maxWidth: 640 }}>
            <Alert severity="warning" data-testid="deposit-warning"><strong>{t.warning}</strong></Alert>
            <Card component="section" aria-labelledby="sample-title">
              <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                <Stack spacing={2}>
                  <Typography id="sample-title" variant="h2" sx={{ fontSize: "1.25rem" }}>{t.sampleTitle}</Typography>
                  <Typography color="textSecondary">{t.sampleIntro}</Typography>
                  <TextField
                    id="sample-amount"
                    label={t.sampleAmount}
                    value={sampleAmount}
                    onChange={(event) => setSampleAmount(event.target.value)}
                    error={!sampleOk}
                    helperText={sampleOk ? undefined : sampleCents !== null && sampleCents > CHECK_LIMITS.perCheckCents ? t.overCheck(formatCents(CHECK_LIMITS.perCheckCents)) : t.amountError}
                    slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20 } }}
                    sx={{ maxWidth: 320 }}
                  />
                  <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                    {SIDES.map((side) => (
                      <Button
                        key={side}
                        variant="outlined"
                        startIcon={<DownloadRounded />}
                        href={sampleOk ? sampleCheckHref(side, sampleCents!) : undefined}
                        disabled={!sampleOk}
                        data-testid={`sample-${side}`}
                        {...{ download: "" }}
                      >
                        {side === CheckImageSide.Front ? t.sampleFront : t.sampleBack}
                      </Button>
                    ))}
                  </Stack>
                </Stack>
              </CardContent>
            </Card>

            {request?.isUnknown && (
              <Alert severity="warning" role="alert" data-testid="deposit-unknown">
                <AlertTitle>{t.unknownTitle}</AlertTitle>
                {t.unknownReview}
              </Alert>
            )}
            {!flow.accounts && (flow.loadError ? <LoadError message={flow.loadError} onRetry={flow.load} /> : <Skeleton variant="rounded" height={240} role="status" aria-label={t.loading} />)}
            {flow.accounts && (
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
                    helperText={errors.amountCents ?? (limits ? t.limits(formatCents(limits.perCheckCents), formatCents(limits.perDayCents), formatCents(limits.leftTodayCents)) : undefined)}
                    required
                    slotProps={{ htmlInput: { inputMode: "decimal", autoComplete: "off", maxLength: 20 } }}
                  />
                  {SIDES.map((side) => (
                    <PhotoField
                      key={side}
                      side={side}
                      preview={flow.previews[side]}
                      hasImage={Boolean(form[side])}
                      error={errors[side === CheckImageSide.Front ? "frontImageId" : "backImageId"]}
                      isUploading={flow.uploading === side}
                      isDisabled={Boolean(flow.uploading)}
                      onChoose={flow.choose}
                    />
                  ))}
                  <Button type="submit" variant="contained" size="large" disabled={isLoading || Boolean(flow.uploading)} data-testid="deposit-review">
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
                [t.rows.front, t.rows.added],
                [t.rows.back, t.rows.added],
              ]}
            />
            <Stack direction="row" spacing={2} useFlexGap sx={{ flexWrap: "wrap" }}>
              {SIDES.map((side) => flow.previews[side] && (
                <Box key={side} component="img" src={flow.previews[side]} alt={t.preview(t.sides[side])} sx={{ width: { xs: "100%", sm: 240 }, height: "auto", border: 1, borderColor: "outlineVariant", borderRadius: 1 }} />
              ))}
            </Stack>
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
