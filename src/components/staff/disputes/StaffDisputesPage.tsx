"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useState } from "react";
import Amount from "@/components/shared/Amount";
import StatusChip from "@/components/shared/StatusChip";
import { STAFF_DISPUTE_API } from "@/components/staff/disputes/api";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { transactionTypeNames } from "@/resources/accounts";
import { disputeStatusTones, staffDisputesContent as t, staffDisputeStatusNames } from "@/resources/disputes";
import { staffMemberContent } from "@/resources/staff-members";
import { StaffDisputePage, StaffDisputeRow } from "@/types/dispute";
import { formatEventTime } from "@/utils/date";

// The open disputes, oldest first, 20 a page (D77; design.md, Phase 6B).
export default function StaffDisputesPage() {
  const { isLoading, error, errorStatus, sendHttpRequest } = useHttp();
  const [rows, setRows] = useState<StaffDisputeRow[] | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);

  const load = useCallback(
    (after: string | null) =>
      sendHttpRequest({
        requestConfig: { url: STAFF_DISPUTE_API.QUEUE(after), method: "GET" },
        successRes: (res) => {
          const page = res.data.data as StaffDisputePage;
          setRows((before) => (!after || !before ? page.disputes : [...before, ...page.disputes.filter(({ id }) => !before.some((row) => row.id === id))]));
          setCount(page.count);
          setCursor(page.nextCursor);
        },
      }),
    [sendHttpRequest],
  );

  useEffect(() => {
    load(null);
  }, [load]);

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="textSecondary">
              {t.intro}
              {count !== null && (
                <Box component="span" data-testid="disputes-count">{` ${t.open(count)}.`}</Box>
              )}
            </Typography>
          </Stack>
          {error && <StaffLoadError message={error} status={errorStatus} onRetry={() => load(null)} />}
          <Card>
            <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
              {!rows && !error && (
                <Stack spacing={1} role="status" aria-label={t.loading} aria-busy="true">
                  <Skeleton variant="rounded" height={64} />
                  <Skeleton variant="rounded" height={64} />
                </Stack>
              )}
              {rows?.length === 0 && <Typography data-testid="disputes-empty">{t.empty}</Typography>}
              {rows && rows.length > 0 && (
                <Box component="ul" aria-label={t.title} data-testid="disputes-queue" sx={{ listStyle: "none", m: 0, p: 0 }}>
                  {rows.map((row, index) => (
                    <Box
                      component="li"
                      key={row.id}
                      data-testid="dispute-row"
                      data-reference={row.reference}
                      sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1.5, borderTop: index ? 1 : 0, borderColor: "outlineVariant" }}
                    >
                      <Stack sx={{ minWidth: 0 }}>
                        <Link href={ROUTES.STAFF_DISPUTE(row.id)} sx={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, minHeight: 48, fontWeight: 600 }}>
                          <Amount cents={row.amountCents} />
                          <Box component="span" sx={{ fontWeight: 400 }}>{transactionTypeNames[row.type]}</Box>
                          <Box component="span" className="tabular" sx={{ fontWeight: 400 }}>{row.reference}</Box>
                        </Link>
                        <Typography variant="body2" color="textSecondary" sx={{ overflowWrap: "anywhere" }}>
                          {row.member && (
                            <>
                              {row.member.name} · {staffMemberContent.memberNumber} <span className="tabular">{row.member.memberNumber}</span> ·{" "}
                            </>
                          )}
                          {t.submitted(formatEventTime(row.submittedAt))}
                        </Typography>
                      </Stack>
                      <StatusChip label={staffDisputeStatusNames[row.status]} tone={disputeStatusTones[row.status]} testId="dispute-status" />
                    </Box>
                  ))}
                </Box>
              )}
              {cursor && (
                <Button variant="outlined" onClick={() => load(cursor)} disabled={isLoading} sx={{ mt: 2 }}>
                  {isLoading ? t.loadingMore : t.showMore}
                </Button>
              )}
            </CardContent>
          </Card>
        </Stack>
      </Container>
    </Box>
  );
}
