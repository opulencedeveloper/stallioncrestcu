"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Tab from "@mui/material/Tab";
import Tabs from "@mui/material/Tabs";
import Typography from "@mui/material/Typography";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Amount from "@/components/shared/Amount";
import StatusChip from "@/components/shared/StatusChip";
import { STAFF_REVERSAL_API } from "@/components/staff/reversals/api";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { useStaffProfile } from "@/hooks/useStaffProfile";
import { transactionTypeNames } from "@/resources/accounts";
import { reversalsContent as t, reversalStatusNames, reversalStatusTones } from "@/resources/reversals";
import { ReversalRequest, ReversalRequestPage } from "@/types/reversal";
import { formatEventTime } from "@/utils/date";
import { ReversalView } from "@/utils/enum";

// One list of requests, 20 a page with "Show more".
function RequestList({ view, onCount }: { view: ReversalView; onCount?: (count: number) => void }) {
  const { isLoading, error, errorStatus, sendHttpRequest } = useHttp();
  const [rows, setRows] = useState<ReversalRequest[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);

  const load = useCallback(
    (after: string | null) =>
      sendHttpRequest({
        requestConfig: { url: STAFF_REVERSAL_API.LIST(view, after), method: "GET" },
        successRes: (res) => {
          const page = res.data.data as ReversalRequestPage;
          setRows((before) => (!after || !before ? page.requests : [...before, ...page.requests.filter(({ id }) => !before.some((row) => row.id === id))]));
          setCursor(page.nextCursor);
          onCount?.(page.count);
        },
      }),
    [onCount, sendHttpRequest, view],
  );

  useEffect(() => {
    load(null);
  }, [load]);

  return (
    <Card>
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        {error && <StaffLoadError message={error} status={errorStatus} onRetry={() => load(null)} />}
        {!rows && !error && (
          <Stack spacing={1} role="status" aria-label={t.loading} aria-busy="true">
            <Skeleton variant="rounded" height={64} />
            <Skeleton variant="rounded" height={64} />
          </Stack>
        )}
        {rows?.length === 0 && <Typography data-testid="reversals-empty">{view === ReversalView.Queue ? t.emptyQueue : t.empty}</Typography>}
        {rows && rows.length > 0 && (
          <Box component="ul" aria-label={view === ReversalView.Queue ? t.queueTitle : view === ReversalView.All ? t.all : t.mine} data-testid="reversals-list" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {rows.map((row, index) => (
              <Box
                component="li"
                key={row.id}
                data-testid="reversal-row"
                data-reference={row.journal.reference}
                sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1.5, borderTop: index ? 1 : 0, borderColor: "outlineVariant" }}
              >
                <Stack sx={{ minWidth: 0 }}>
                  <Link href={ROUTES.STAFF_REVERSAL(row.id)} sx={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, minHeight: 48, fontWeight: 600 }}>
                    <Amount cents={row.journal.totalCents} />
                    <Box component="span" sx={{ fontWeight: 400 }}>{transactionTypeNames[row.journal.type]}</Box>
                    <Box component="span" className="tabular" sx={{ fontWeight: 400 }}>{row.journal.reference}</Box>
                  </Link>
                  <Typography variant="body2" color="textSecondary" sx={{ overflowWrap: "anywhere" }}>
                    {t.requested(row.requestedBy, formatEventTime(row.requestedAt))}
                    {row.members.length > 0 && ` · ${row.members.join(", ")}`}
                  </Typography>
                </Stack>
                <StatusChip label={reversalStatusNames[row.status]} tone={reversalStatusTones[row.status]} testId="reversal-status" />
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
  );
}

// Reversals (D75; design.md, Phase 6B): a teller sees their own requests; a
// compliance admin the approval queue (count, oldest first) and all
// requests, as two tabs kept in the address.
export default function ReversalsPage() {
  const profile = useStaffProfile();
  const router = useRouter();
  const pathname = usePathname();
  const tab = useSearchParams().get("view") === ReversalView.All ? ReversalView.All : ReversalView.Queue;
  const [waiting, setWaiting] = useState<number | null>(null);
  const approves = profile?.tools.approveReversals ?? false;

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="textSecondary">{approves ? t.intro : t.introMine}</Typography>
          </Stack>
          {!profile && <Skeleton variant="rounded" height={160} role="status" aria-label={t.loading} />}
          {profile && !approves && (
            <Stack spacing={2} component="section" aria-labelledby="reversals-mine-title">
              <Typography id="reversals-mine-title" variant="h2" sx={{ fontSize: "1.375rem" }}>{t.mine}</Typography>
              <RequestList view={ReversalView.Mine} />
            </Stack>
          )}
          {profile && approves && (
            <Stack spacing={2}>
              <Tabs
                value={tab}
                onChange={(_, next: ReversalView) => router.replace(next === ReversalView.All ? `${pathname}?view=${ReversalView.All}` : pathname, { scroll: false })}
                aria-label={t.title}
                // On a phone the two share the row and their words wrap, so
                // nothing is cut off at 320 px or at 200% text, as on the
                // Cash page (Phase 7D, task 1a; design.md §16).
                sx={{ "& .MuiTab-root": { flex: { xs: "1 1 0", sm: "0 0 auto" }, minWidth: 0, maxWidth: { xs: "none", sm: 360 } } }}
              >
                <Tab value={ReversalView.Queue} label={waiting === null ? t.queueTitle : t.queue(waiting)} id="reversals-tab-queue" aria-controls="reversals-panel" data-testid="reversals-tab-queue" sx={{ minHeight: 48 }} />
                <Tab value={ReversalView.All} label={t.all} id="reversals-tab-all" aria-controls="reversals-panel" data-testid="reversals-tab-all" sx={{ minHeight: 48 }} />
              </Tabs>
              <Box id="reversals-panel" role="tabpanel" aria-labelledby={tab === ReversalView.All ? "reversals-tab-all" : "reversals-tab-queue"}>
                {tab === ReversalView.Queue && waiting !== null && (
                  <Typography color="textSecondary" role="status" data-testid="reversals-waiting" sx={{ mb: 2 }}>
                    {t.waitingCount(waiting)}
                  </Typography>
                )}
                <RequestList key={tab} view={tab} onCount={tab === ReversalView.Queue ? setWaiting : undefined} />
              </Box>
            </Stack>
          )}
        </Stack>
      </Container>
    </Box>
  );
}
