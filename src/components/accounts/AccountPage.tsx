"use client";

import DescriptionRounded from "@mui/icons-material/DescriptionRounded";
import RequestQuoteRounded from "@mui/icons-material/RequestQuoteRounded";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import CardSummary from "@/components/accounts/CardSummary";
import HoldAmount from "@/components/accounts/HoldAmount";
import InterestSummary from "@/components/accounts/InterestSummary";
import OverdraftProtection from "@/components/accounts/OverdraftProtection";
import StaffHolds from "@/components/accounts/StaffHolds";
import Transactions from "@/components/accounts/Transactions";
import CertificatePanel from "@/components/certificates/CertificatePanel";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import PendingTransfers from "@/components/transfers/PendingTransfers";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import MoveMoneyButton from "@/components/shared/MoveMoneyButton";
import { ACCOUNT_API } from "@/constants/account";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { accountNames, accountsContent as t, statusNames, transactionsContent } from "@/resources/accounts";
import { depositContent } from "@/resources/check-deposits";
import { AccountDetails, AccountIdProps, TransactionMarks } from "@/types/account";
import { formatDate } from "@/utils/date";
import { AccountStatus, AccountType } from "@/utils/enum";
import { formatRate } from "@/utils/money";

// The member's marks on a history row (design.md, Phase 6B): links within
// this account's history, the member's own dispute pages, and "Dispute this
// transaction" where the server says it can be.
function memberMarks(accountId: string): TransactionMarks {
  return {
    referenceHref: (reference) => ROUTES.ACCOUNT_REFERENCE(accountId, reference),
    disputeHref: ROUTES.DISPUTE,
    action: (row) =>
      row.disputable ? (
        <Button variant="text" href={ROUTES.DISPUTE_TRANSACTION(accountId, row.reference)} data-testid="dispute-transaction" sx={{ px: 1 }}>
          {transactionsContent.dispute}
        </Button>
      ) : null,
  };
}

export default function AccountPage({ accountId }: AccountIdProps) {
  const marks = memberMarks(accountId);
  const { data: account, isMissing, error, load } = useAccountData<AccountDetails>(ACCOUNT_API.DETAIL(accountId));
  // A certificate's close adds entries: the history is loaded again with it.
  const [historyVersion, setHistoryVersion] = useState(0);
  const certificateChanged = () => {
    load();
    setHistoryVersion((version) => version + 1);
  };
  if (isMissing) return <NotFoundMessage />;
  const isCertificate = account?.type === AccountType.Certificate;

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.ACCOUNTS} label={t.allAccounts} />
        {error && <LoadError message={error} onRetry={load} />}
        {account && (
          <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
            <Typography variant="h1">
              {accountNames[account.type]} <span className="tabular">{account.maskedNumber}</span>
            </Typography>
            {account.status !== AccountStatus.Open && <Chip label={statusNames[account.status]} />}
            {!isCertificate && <MoveMoneyButton />}
          </Stack>
        )}
      </Stack>
      {!account && !error && (
        <Stack spacing={2} role="status" aria-label={t.loading} aria-busy="true">
          <Skeleton variant="text" sx={{ fontSize: "2rem", maxWidth: 280 }} />
          <Skeleton variant="rounded" height={200} />
          <Skeleton variant="rounded" height={320} />
        </Stack>
      )}
      {account && isCertificate && (
        <>
          <CertificatePanel accountId={accountId} onChanged={certificateChanged} />
          <Transactions key={historyVersion} accountId={accountId} marks={marks} />
        </>
      )}
      {account && !isCertificate && (
        <>
          <Card>
            <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
              <Stack direction={{ xs: "column", md: "row" }} spacing={3} sx={{ justifyContent: "space-between", alignItems: { md: "flex-end" } }}>
                <Stack spacing={2} sx={{ minWidth: 0 }}>
                  <div>
                    <Typography color="textSecondary">{t.available}</Typography>
                    <Typography component="div" data-testid="available" sx={{ fontSize: "clamp(1.5rem, 8vw, 2.25rem)", lineHeight: 1.25, fontWeight: 600 }}>
                      <Amount cents={account.availableCents} />
                    </Typography>
                  </div>
                  <div>
                    <Typography variant="body2" color="textSecondary">{t.current}</Typography>
                    <Typography component="div" data-testid="current" sx={{ fontWeight: 600 }}>
                      <Amount cents={account.balanceCents} />
                    </Typography>
                  </div>
                  {account.holdsCents > 0 && (
                    <div>
                      <HoldAmount cents={account.holdsCents} />
                      <Typography variant="body2" color="textSecondary" data-testid="hold-note">{t.holdNote}</Typography>
                    </div>
                  )}
                  <StaffHolds holds={account.staffHolds ?? []} />
                  <Typography variant="body2" color="textSecondary">
                    {account.interestRateBps !== null && !account.interest && `${t.interestRate(formatRate(account.interestRateBps))} · `}
                    {t.opened(formatDate(account.openedOn))}
                  </Typography>
                </Stack>
                <Button href={ROUTES.STATEMENTS(accountId)} variant="outlined" startIcon={<DescriptionRounded />} sx={{ flex: "none" }}>
                  {t.statements}
                </Button>
              </Stack>
            </CardContent>
          </Card>
          {account.interest && <InterestSummary interest={account.interest} />}
          {account.status === AccountStatus.Open && (
            <Button href={ROUTES.DEPOSIT_CHECK} variant="outlined" startIcon={<RequestQuoteRounded />} sx={{ alignSelf: "flex-start" }} data-testid="deposit-check-link">
              {depositContent.title}
            </Button>
          )}
          {account.type === AccountType.Checking && <CardSummary accountId={accountId} />}
          {account.overdraftProtection !== null && <OverdraftProtection accountId={accountId} isOn={account.overdraftProtection} />}
          <PendingTransfers accountId={accountId} hasHolds={account.holdsCents > 0} />
          <Transactions accountId={accountId} marks={marks} />
        </>
      )}
    </MemberPage>
  );
}
