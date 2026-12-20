"use client";

import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import { useCallback, useEffect, useState } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import BackLink from "@/components/shared/BackLink";
import StaffNotFound from "@/components/staff/members/StaffNotFound";
import { STAFF_MEMBER_API } from "@/components/staff/members/api";
import StaffLoadError from "@/components/staff/StaffLoadError";
import StatementBody from "@/components/statements/StatementBody";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { statementsContent } from "@/resources/accounts";
import { staffAccountContent as t } from "@/resources/staff-members";
import { Statement } from "@/types/account";
import { StaffStatementPageProps } from "@/types/staff";

// A member's monthly statement as staff see it: the member's own layout,
// printable, with the footer line on every printed page (D68).
export default function StaffStatementPage({ memberId, accountId, period }: StaffStatementPageProps) {
  const { error, errorStatus, sendHttpRequest } = useHttp();
  const [statement, setStatement] = useState<Statement | null>(null);
  const [isMissing, setIsMissing] = useState(false);

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url: STAFF_MEMBER_API.STATEMENT(memberId, accountId, period), method: "GET" },
        successRes: (res) => setStatement(res.data.data as Statement),
        errorRes: ({ status }) => {
          if (status !== 404) return;
          setIsMissing(true);
          return false;
        },
      }),
    [accountId, memberId, period, sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (isMissing) return <StaffNotFound />;

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          {errorStatus !== 403 && <BackLink href={ROUTES.STAFF_MEMBER_ACCOUNT(memberId, accountId)} label={t.allAccount} />}
          {error && <StaffLoadError message={error} status={errorStatus} onRetry={load} />}
          {!statement && !error && <RowsSkeleton label={statementsContent.loadingOne} />}
          {statement && <StatementBody statement={statement} />}
        </Stack>
      </Container>
    </Box>
  );
}
