"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useState } from "react";
import { STAFF_CHECK_API } from "@/components/staff/check-deposits/api";
import Amount from "@/components/shared/Amount";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { staffDepositContent as t } from "@/resources/check-deposits";
import { StaffCheckQueue, StaffCheckRow } from "@/types/check-deposit";
import { formatEventTime } from "@/utils/date";

// The queue of check deposits, oldest first, 20 a page (D66).
export default function StaffCheckDepositsPage() {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [rows, setRows] = useState<StaffCheckRow[] | null>(null);
  const [page, setPage] = useState<Pick<StaffCheckQueue, "page" | "pages" | "waiting"> | null>(null);

  const load = useCallback(
    (number: number) =>
      sendHttpRequest({
        requestConfig: { url: STAFF_CHECK_API.QUEUE(number), method: "GET" },
        successRes: (res) => {
          const queue = res.data.data as StaffCheckQueue;
          setRows((before) => (number === 1 || !before ? queue.deposits : [...before, ...queue.deposits.filter(({ id }) => !before.some((row) => row.id === id))]));
          setPage({ page: queue.page, pages: queue.pages, waiting: queue.waiting });
        },
      }),
    [sendHttpRequest],
  );

  useEffect(() => {
    load(1);
  }, [load]);

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="textSecondary">
              {t.intro}
              {page && ` ${t.waiting(page.waiting)}.`}
            </Typography>
          </Stack>
          {error && (
            <Alert severity="error" role="alert" action={<Button color="inherit" onClick={() => load(1)}>{t.tryAgain}</Button>}>
              {error}
            </Alert>
          )}
          <Card>
            <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
              {!rows && !error && (
                <Stack spacing={1} role="status" aria-label={t.loading} aria-busy="true">
                  <Skeleton variant="rounded" height={64} />
                  <Skeleton variant="rounded" height={64} />
                </Stack>
              )}
              {rows?.length === 0 && <Typography data-testid="staff-queue-empty">{t.none}</Typography>}
              {rows && rows.length > 0 && (
                <Box component="ul" aria-label={t.title} data-testid="staff-queue" sx={{ listStyle: "none", m: 0, p: 0 }}>
                  {rows.map((row, index) => (
                    <Box component="li" key={row.id} sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1.5, borderTop: index ? 1 : 0, borderColor: "outlineVariant" }}>
                      <Stack sx={{ minWidth: 0 }}>
                        <Link href={ROUTES.STAFF_CHECK_DEPOSIT(row.id)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, fontWeight: 600 }}>
                          <Amount cents={row.amountCents} />
                          <Box component="span" sx={{ ml: 1, fontWeight: 400 }}>{accountNames[row.accountType]}</Box>
                        </Link>
                        <Typography variant="body2" color="textSecondary">
                          {row.memberName} · {t.memberNumber} <span className="tabular">{row.memberNumber}</span> · {t.submitted(formatEventTime(row.submittedAt))}
                        </Typography>
                        {row.claim && <Typography variant="body2" data-testid="staff-claim">{t.inReviewBy(row.claim.staffName, formatEventTime(row.claim.since))}</Typography>}
                      </Stack>
                      {row.hasDuplicate && <Chip size="small" variant="outlined" label={t.duplicate} sx={{ color: "warning.main", borderColor: "currentColor", fontWeight: 600 }} />}
                    </Box>
                  ))}
                </Box>
              )}
              {page && page.page < page.pages && (
                <Button variant="outlined" onClick={() => load(page.page + 1)} disabled={isLoading} sx={{ mt: 2 }}>
                  {t.showMore}
                </Button>
              )}
            </CardContent>
          </Card>
        </Stack>
      </Container>
    </Box>
  );
}
