"use client";

import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import StatementBody from "@/components/statements/StatementBody";
import { ACCOUNT_API } from "@/constants/account";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { statementsContent as t } from "@/resources/accounts";
import { Statement, StatementPageProps } from "@/types/account";

// One month of one account, on screen and on paper (design.md §9).
export default function StatementPage({ accountId, period }: StatementPageProps) {
  const { data: statement, isMissing, error, load } = useAccountData<Statement>(ACCOUNT_API.STATEMENT(accountId, period));
  if (isMissing) return <NotFoundMessage />;

  return (
    <MemberPage>
      <BackLink href={ROUTES.STATEMENTS(accountId)} label={t.all} />
      {error && <LoadError message={error} onRetry={load} />}
      {!statement && !error && <RowsSkeleton label={t.loadingOne} />}
      {statement && (
        <StatementBody statement={statement} />
      )}
    </MemberPage>
  );
}
