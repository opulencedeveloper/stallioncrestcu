"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import DepositStatusChip from "@/components/check-deposits/DepositStatusChip";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import TransferSummary from "@/components/transfers/TransferSummary";
import { CHECK_DEPOSIT_API, checkImageHref } from "@/constants/check-deposit";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { accountNames } from "@/resources/accounts";
import { depositContent as t, rejectReasonNames } from "@/resources/check-deposits";
import { CheckDeposit } from "@/types/check-deposit";
import { formatDate, formatEventTime } from "@/utils/date";
import { CheckDepositStatus, CheckImageSide } from "@/utils/enum";
import { formatCents } from "@/utils/money";

// One check deposit: its steps with their times, the reason if rejected,
// the photos while they are kept (design.md, Phase 5B).
export default function CheckDepositPage({ depositId }: { depositId: string }) {
  const { data, isMissing, error, load } = useAccountData<{ deposit: CheckDeposit }>(CHECK_DEPOSIT_API.DETAIL(depositId));
  if (isMissing) return <NotFoundMessage />;
  const deposit = data?.deposit;
  const isApproved = deposit?.status === CheckDepositStatus.Approved;
  const isRejected = deposit?.status === CheckDepositStatus.Rejected;
  const isDecided = isApproved || isRejected;

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.CHECK_DEPOSITS} label={t.allDeposits} />
        {error && <LoadError message={error} onRetry={load} />}
        {deposit && (
          <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
            <Typography variant="h1">{t.oneTitle(formatCents(deposit.amountCents))}</Typography>
            <DepositStatusChip status={deposit.status} />
          </Stack>
        )}
      </Stack>
      {!deposit && !error && <Skeleton variant="rounded" height={320} role="status" aria-label={t.listLoading} />}
      {deposit && (
        <>
          {isRejected && deposit.rejectReason && <Alert severity="error" data-testid="deposit-reason">{t.rejected(rejectReasonNames[deposit.rejectReason].toLowerCase())}</Alert>}
          <Card component="section" aria-labelledby="steps-title">
            <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
              <Stack spacing={2}>
                <TransferSummary rows={[[t.rows.account, `${accountNames[deposit.account.type]} ${deposit.account.maskedNumber}`]]} />
                <Typography id="steps-title" variant="h2" sx={{ fontSize: "1.25rem" }}>{t.steps}</Typography>
                <Box component="ol" data-testid="deposit-steps" sx={{ m: 0, pl: 3, "& li": { py: 0.5 } }}>
                  {deposit.steps.map((each) => (
                    <li key={`${each.status}-${each.at}`}>
                      <Typography component="span" sx={{ fontWeight: 600 }}>{t.stepNames[each.status]}</Typography>
                      <Typography component="span" color="textSecondary">{` · ${formatEventTime(each.at)}`}</Typography>
                    </li>
                  ))}
                  {isApproved && deposit.firstReleaseOn && (
                    <li>
                      <Typography component="span" data-testid="deposit-available">
                        {deposit.secondReleaseOn
                          ? `${t.available(formatCents(deposit.firstReleaseCents ?? 0), formatDate(deposit.firstReleaseOn))}. ${t.restAvailable(formatDate(deposit.secondReleaseOn))}.`
                          : `${t.allAvailable(formatDate(deposit.firstReleaseOn))}.`}
                      </Typography>
                    </li>
                  )}
                </Box>
              </Stack>
            </CardContent>
          </Card>
          <Card component="section" aria-labelledby="photos-title">
            <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
              <Typography id="photos-title" variant="h2" sx={{ fontSize: "1.25rem", mb: 2 }}>{t.images}</Typography>
              {deposit.imagesDeleted ? (
                <Typography data-testid="images-deleted">{t.imagesDeleted}</Typography>
              ) : (
                <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                  {[CheckImageSide.Front, CheckImageSide.Back].map((side) => (
                    <Box key={side} component="img" src={checkImageHref(deposit.id, side)} alt={t.preview(t.sides[side])} sx={{ width: { xs: "100%", md: "calc(50% - 8px)" }, height: "auto", border: 1, borderColor: "outlineVariant", borderRadius: 1 }} />
                  ))}
                </Stack>
              )}
              {isDecided && !deposit.imagesDeleted && <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>{t.imagesKept}</Typography>}
            </CardContent>
          </Card>
        </>
      )}
    </MemberPage>
  );
}
