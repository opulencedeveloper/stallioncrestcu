"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useState } from "react";
import HoldAmount from "@/components/accounts/HoldAmount";
import InterestSummary from "@/components/accounts/InterestSummary";
import Transactions from "@/components/accounts/Transactions";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import MemberStatusChip from "@/components/staff/members/MemberStatusChip";
import StaffHoldList from "@/components/staff/members/StaffHoldList";
import StaffNotFound from "@/components/staff/members/StaffNotFound";
import { Rows, Section } from "@/components/staff/members/StaffSection";
import { STAFF_MEMBER_API } from "@/components/staff/members/api";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { useStaffProfile } from "@/hooks/useStaffProfile";
import { accountNames, statementsContent, statusNames, transactionsContent } from "@/resources/accounts";
import { staffAccountContent as t, staffMemberContent } from "@/resources/staff-members";
import { TransactionMarks } from "@/types/account";
import { StaffAccountDetails, StaffAccountPageProps } from "@/types/staff";
import { formatDate, formatMonth } from "@/utils/date";
import { AccountStatus } from "@/utils/enum";

// One account of a member, read only (D68; design.md §7, Phase 6A): the
// balances, the holds, the member's own history component and the
// statement months.
export default function StaffAccountPage({ memberId, accountId }: StaffAccountPageProps) {
  const { error, errorStatus, sendHttpRequest } = useHttp();
  const tools = useStaffProfile()?.tools ?? null;
  // The staff marks (design.md, Phase 6B): links within this history, the
  // dispute page for staff who resolve disputes, and "Reverse transaction"
  // on a row the server says can be reversed, for staff who may request it.
  const marks: TransactionMarks = {
    referenceHref: (reference) => ROUTES.STAFF_MEMBER_ACCOUNT_REFERENCE(memberId, accountId, reference),
    disputeHref: tools?.disputes ? ROUTES.STAFF_DISPUTE : null,
    action: (row) =>
      tools?.reversals && row.reversible ? (
        <Button variant="text" href={ROUTES.STAFF_REVERSE(memberId, row.reference)} data-testid="reverse-transaction" sx={{ px: 1 }}>
          {transactionsContent.reverse}
        </Button>
      ) : null,
  };
  const [details, setDetails] = useState<StaffAccountDetails | null>(null);
  const [isMissing, setIsMissing] = useState(false);

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url: STAFF_MEMBER_API.ACCOUNT(memberId, accountId), method: "GET" },
        successRes: (res) => setDetails(res.data.data as StaffAccountDetails),
        errorRes: ({ status }) => {
          if (status !== 404) return;
          setIsMissing(true);
          return false;
        },
      }),
    [accountId, memberId, sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (isMissing) return <StaffNotFound />;
  const account = details?.account;
  const memberName = details ? `${details.member.firstName} ${details.member.lastName}` : null;
  const holds = account ? account.holds.filter((hold) => hold.status === "active").map((hold) => ({ hold, account })) : [];

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          {errorStatus !== 403 && <BackLink href={ROUTES.STAFF_MEMBER(memberId)} label={memberName ?? t.member} />}
          {error && <StaffLoadError message={error} status={errorStatus} onRetry={load} />}
          {!details && !error && (
            <Stack spacing={2} role="status" aria-label={t.loading} aria-busy="true">
              <Skeleton variant="text" sx={{ fontSize: "2rem", maxWidth: 320 }} />
              <Skeleton variant="rounded" height={200} />
            </Stack>
          )}
          {details && account && (
            <>
              <Stack spacing={1}>
                <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                  <Typography variant="h1">
                    {accountNames[account.type]} <span className="tabular">{account.maskedNumber}</span>
                  </Typography>
                  {account.status !== AccountStatus.Open && <Chip label={statusNames[account.status]} />}
                </Stack>
                <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                  <Typography color="textSecondary" sx={{ overflowWrap: "anywhere" }}>
                    {memberName} · <span className="tabular">{staffMemberContent.memberNumber} {details.member.memberNumber}</span> · {t.opened(formatDate(account.openedOn))}
                  </Typography>
                  <MemberStatusChip status={details.member.status} />
                </Stack>
              </Stack>

              <Box sx={{ display: "grid", gap: 3, alignItems: "start", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1fr)" } }}>
                <Section id="balances" title={t.balances}>
                  <Typography variant="body2" color="textSecondary">{staffMemberContent.available}</Typography>
                  <Typography component="div" data-testid="staff-available" sx={{ fontSize: "clamp(1.5rem, 8vw, 2.25rem)", fontWeight: 600, lineHeight: 1.25 }}>
                    <Amount cents={account.availableCents} />
                  </Typography>
                  <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>{staffMemberContent.current}</Typography>
                  <Typography component="div" data-testid="staff-current" sx={{ fontWeight: 600 }}>
                    <Amount cents={account.balanceCents} />
                  </Typography>
                  {account.holdsCents > 0 && (
                    <Box sx={{ mt: 1 }}>
                      <HoldAmount cents={account.holdsCents} />
                    </Box>
                  )}
                </Section>
                <Section id="holds" title={staffMemberContent.holds}>
                  <StaffHoldList holds={holds} />
                </Section>
              </Box>

              {details.interest && <InterestSummary interest={details.interest} />}

              <Section id="statements" title={statementsContent.title}>
                {details.statements.length === 0 ? (
                  <Typography color="textSecondary" data-testid="statements-empty">{t.noStatements}</Typography>
                ) : (
                  <Rows label={statementsContent.title} testId="statements">
                    {details.statements.map((statement) => (
                      <Stack component="li" key={statement.period} direction="row" useFlexGap sx={{ columnGap: 2, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}>
                        <Link href={ROUTES.STAFF_MEMBER_STATEMENT(memberId, accountId, statement.period)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48 }}>
                          {formatMonth(statement.period)}
                        </Link>
                        <Typography component="div" variant="body2" color="textSecondary">
                          {statementsContent.closing} <Amount cents={statement.closingBalanceCents} />
                        </Typography>
                      </Stack>
                    ))}
                  </Rows>
                )}
              </Section>

              <Transactions accountId={accountId} historyUrl={STAFF_MEMBER_API.TRANSACTIONS(memberId, accountId)} canExport={false} marks={marks} />
            </>
          )}
        </Stack>
      </Container>
    </Box>
  );
}
