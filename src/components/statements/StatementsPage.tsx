"use client";

import DescriptionRounded from "@mui/icons-material/DescriptionRounded";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import EmptyState from "@/components/shared/EmptyState";
import LoadError from "@/components/shared/LoadError";
import { ACCOUNT_API } from "@/constants/account";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { accountNames, statementsContent as t } from "@/resources/accounts";
import { Account, AccountIdProps, StatementSummary } from "@/types/account";
import { formatMonth } from "@/utils/date";

export default function StatementsPage({ accountId }: AccountIdProps) {
  const account = useAccountData<Account>(ACCOUNT_API.DETAIL(accountId));
  const list = useAccountData<{ statements: StatementSummary[] }>(ACCOUNT_API.STATEMENTS(accountId));
  if (account.isMissing || list.isMissing) return <NotFoundMessage />;

  const name = account.data && `${accountNames[account.data.type]} ${account.data.maskedNumber}`;
  const statements = list.data?.statements;
  const error = account.error ?? list.error;
  const retry = () => {
    account.load();
    list.load();
  };
  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.ACCOUNT(accountId)} label={name ?? t.account} />
        <Typography variant="h1">{t.title}</Typography>
        <Typography color="textSecondary">{t.intro}</Typography>
      </Stack>
      {error && <LoadError message={error} onRetry={retry} />}
      {!statements && !error && <RowsSkeleton label={t.loading} />}
      {statements?.length === 0 && <EmptyState testId="statements-empty" icon={<DescriptionRounded />} text={t.empty} />}
      {statements && statements.length > 0 && (
        <Card>
          <CardContent sx={{ px: { xs: 2, sm: 3 }, py: 1, "&:last-child": { pb: 1 } }}>
            <Box component="ul" data-testid="statements" aria-label={t.title} sx={{ listStyle: "none", m: 0, p: 0, "& > li:first-of-type": { borderTop: 0 } }}>
              {statements.map((statement) => (
                <Stack
                  component="li"
                  key={statement.period}
                  direction="row"
                  useFlexGap
                  sx={{ borderTop: 1, borderColor: "outlineVariant", py: 1, columnGap: 2, flexWrap: "wrap", justifyContent: "space-between", alignItems: "center" }}
                >
                  <Link href={ROUTES.STATEMENT(accountId, statement.period)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48 }}>
                    {formatMonth(statement.period)}
                  </Link>
                  <Typography component="div" variant="body2" color="textSecondary">
                    {t.closing} <Amount cents={statement.closingBalanceCents} />
                  </Typography>
                </Stack>
              ))}
            </Box>
          </CardContent>
        </Card>
      )}
    </MemberPage>
  );
}
