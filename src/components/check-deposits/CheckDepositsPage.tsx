"use client";

import RequestQuoteRounded from "@mui/icons-material/RequestQuoteRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import DepositStatusChip from "@/components/check-deposits/DepositStatusChip";
import MemberPage from "@/components/dashboard/MemberPage";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import EmptyState from "@/components/shared/EmptyState";
import LoadError from "@/components/shared/LoadError";
import { CHECK_DEPOSIT_API } from "@/constants/check-deposit";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { accountNames } from "@/resources/accounts";
import { depositContent as t } from "@/resources/check-deposits";
import { CheckDepositPage } from "@/types/check-deposit";
import { formatEventTime } from "@/utils/date";

// The member's check deposits, newest first (design.md, Phase 5B).
export default function CheckDepositsPage() {
  const { data: page, error, load } = useAccountData<CheckDepositPage>(CHECK_DEPOSIT_API.LIST);
  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.MOVE_MONEY} label={t.moveMoney} />
        <Stack direction="row" useFlexGap sx={{ justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 1 }}>
          <Stack spacing={1}>
            <Typography variant="h1">{t.listTitle}</Typography>
            <Typography color="textSecondary">{t.listIntro}</Typography>
          </Stack>
          <Button variant="contained" href={ROUTES.DEPOSIT_CHECK} startIcon={<RequestQuoteRounded />}>{t.newDeposit}</Button>
        </Stack>
      </Stack>
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          {error && <LoadError message={error} onRetry={load} />}
          {!page && !error && <RowsSkeleton label={t.listLoading} />}
          {page?.deposits.length === 0 && <EmptyState testId="deposits-empty" icon={<RequestQuoteRounded />} text={t.none} />}
          {page && page.deposits.length > 0 && (
            <Box component="ul" aria-label={t.listTitle} data-testid="deposits" sx={{ listStyle: "none", m: 0, p: 0 }}>
              {page.deposits.map((deposit, index) => (
                <Box component="li" key={deposit.id} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1.5, borderTop: index ? 1 : 0, borderColor: "outlineVariant" }}>
                  <Stack sx={{ minWidth: 0 }}>
                    <Link href={ROUTES.CHECK_DEPOSIT(deposit.id)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, fontWeight: 600 }}>
                      <Amount cents={deposit.amountCents} />
                    </Link>
                    <Typography variant="body2" color="textSecondary">
                      {accountNames[deposit.account.type]} <span className="tabular">{deposit.account.maskedNumber}</span> · {t.submittedAt(formatEventTime(deposit.submittedAt))}
                    </Typography>
                  </Stack>
                  <DepositStatusChip status={deposit.status} />
                </Box>
              ))}
            </Box>
          )}
        </CardContent>
      </Card>
    </MemberPage>
  );
}
