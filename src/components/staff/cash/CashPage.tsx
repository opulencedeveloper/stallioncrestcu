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
import { STAFF_CASH_API } from "@/components/staff/cash/api";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { useStaffProfile } from "@/hooks/useStaffProfile";
import { accountNames } from "@/resources/accounts";
import { cashDirectionNames, cashListContent as t, cashStatusNames, cashStatusTones } from "@/resources/cash";
import { CashRequest, CashRequestPage, CashTotals } from "@/types/cash";
import { formatEventTime } from "@/utils/date";
import { CashView } from "@/utils/enum";

// Today's cash in, out and the difference: a teller's own, everyone's for
// Managers (D110).
function Totals({ today }: { today: CashTotals }) {
  const figures: [string, number, string][] = [
    [t.cashIn, today.depositedCents, "cash-in"],
    [t.cashOut, today.withdrawnCents, "cash-out"],
    [t.difference, today.differenceCents, "cash-difference"],
  ];
  return (
    <Box component="section" aria-labelledby="cash-today-title">
      <Typography id="cash-today-title" variant="h2" sx={{ fontSize: "1.375rem", mb: 1.5 }}>
        {today.scope === "everyone" ? t.todayEveryone : t.todayMine}
      </Typography>
      <Box component="ul" data-testid="cash-today" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(3, minmax(0, 1fr))" } }}>
        {figures.map(([label, cents, testId]) => (
          <Card key={testId} component="li">
            <CardContent sx={{ p: 2, "&:last-child": { pb: 2 } }}>
              <Typography variant="body2" color="textSecondary">{label}</Typography>
              <Typography component="div" data-testid={testId} sx={{ m: 0, fontSize: "clamp(1.25rem, 5vw, 1.5rem)", fontWeight: 600, whiteSpace: "nowrap" }}>
                <Amount cents={cents} />
              </Typography>
            </CardContent>
          </Card>
        ))}
      </Box>
    </Box>
  );
}

function Row({ row, first }: { row: CashRequest; first: boolean }) {
  return (
    <Box
      component="li"
      data-testid="cash-row"
      data-request={row.id}
      sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1.5, borderTop: first ? 0 : 1, borderColor: "outlineVariant" }}
    >
      <Stack sx={{ minWidth: 0 }}>
        <Link href={ROUTES.STAFF_CASH_REQUEST(row.id)} sx={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, minHeight: 48, fontWeight: 600 }}>
          <Box component="span" sx={{ whiteSpace: "nowrap" }}><Amount cents={row.amountCents} /></Box>
          <Box component="span" sx={{ fontWeight: 400 }}>{cashDirectionNames[row.direction]}</Box>
        </Link>
        <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
          {row.member.name} · {accountNames[row.account.type]} <span className="tabular">{row.account.masked}</span>
        </Typography>
        <Typography variant="body2" color="textSecondary" sx={{ overflowWrap: "anywhere" }}>
          {t.requested(row.requestedBy, formatEventTime(row.requestedAt))}
        </Typography>
      </Stack>
      <StatusChip label={cashStatusNames[row.status]} tone={cashStatusTones[row.status]} testId="cash-status" />
    </Box>
  );
}

// One list, 20 a page with "Show more"; its first page gives today's totals.
function RequestList({ view, onPage }: { view: CashView; onPage?: (page: CashRequestPage) => void }) {
  const { isLoading, error, errorStatus, sendHttpRequest } = useHttp();
  const [rows, setRows] = useState<CashRequest[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);

  const load = useCallback(
    (after: string | null) =>
      sendHttpRequest({
        requestConfig: { url: STAFF_CASH_API.LIST(view, after), method: "GET" },
        successRes: (res) => {
          const page = res.data.data as CashRequestPage;
          setRows((before) => (!after || !before ? page.requests : [...before, ...page.requests.filter(({ id }) => !before.some((row) => row.id === id))]));
          setCursor(page.nextCursor);
          if (!after) onPage?.(page);
        },
      }),
    [onPage, sendHttpRequest, view],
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
        {rows?.length === 0 && <Typography data-testid="cash-empty">{view === CashView.Queue ? t.emptyQueue : t.empty}</Typography>}
        {rows && rows.length > 0 && (
          <Box component="ul" aria-label={view === CashView.Queue ? t.queueTitle : view === CashView.All ? t.all : t.mine} data-testid="cash-list" sx={{ listStyle: "none", m: 0, p: 0 }}>
            {rows.map((row, index) => (
              <Row key={row.id} row={row} first={index === 0} />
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

// Cash (D110; design.md §16): today's totals first, then a teller's own
// requests, or for a Manager the ones waiting for approval (count, oldest
// first) and all of them, as two tabs kept in the address.
export default function CashPage() {
  const profile = useStaffProfile();
  const router = useRouter();
  const pathname = usePathname();
  const tab = useSearchParams().get("view") === CashView.All ? CashView.All : CashView.Queue;
  const [page, setPage] = useState<CashRequestPage | null>(null);
  const approves = profile?.tools.approveCash ?? false;
  const waiting = page?.waiting ?? null;

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="textSecondary">{approves ? t.introApprover : t.intro}</Typography>
            <Typography color="textSecondary">{t.howTo}</Typography>
          </Stack>
          {!profile && <Skeleton variant="rounded" height={160} role="status" aria-label={t.loading} />}
          {page && <Totals today={page.today} />}
          {profile && !approves && (
            <Stack spacing={2} component="section" aria-labelledby="cash-mine-title">
              <Typography id="cash-mine-title" variant="h2" sx={{ fontSize: "1.375rem" }}>{t.mine}</Typography>
              <RequestList view={CashView.Mine} onPage={setPage} />
            </Stack>
          )}
          {profile && approves && (
            <Stack spacing={2}>
              <Tabs
                value={tab}
                onChange={(_, next: CashView) => router.replace(next === CashView.All ? `${pathname}?view=${CashView.All}` : pathname, { scroll: false })}
                aria-label={t.title}
                // On a phone the two share the row and their words wrap, so
                // nothing is cut off at 200% text (design.md §16).
                sx={{ "& .MuiTab-root": { flex: { xs: "1 1 0", sm: "0 0 auto" }, minWidth: 0, maxWidth: { xs: "none", sm: 360 } } }}
              >
                <Tab value={CashView.Queue} label={waiting === null ? t.queueTitle : t.queue(waiting)} id="cash-tab-queue" aria-controls="cash-panel" data-testid="cash-tab-queue" sx={{ minHeight: 48 }} />
                <Tab value={CashView.All} label={t.all} id="cash-tab-all" aria-controls="cash-panel" data-testid="cash-tab-all" sx={{ minHeight: 48 }} />
              </Tabs>
              <Box id="cash-panel" role="tabpanel" aria-labelledby={tab === CashView.All ? "cash-tab-all" : "cash-tab-queue"}>
                {tab === CashView.Queue && waiting !== null && (
                  <Typography color="textSecondary" role="status" data-testid="cash-waiting" sx={{ mb: 2 }}>
                    {t.waitingCount(waiting)}
                  </Typography>
                )}
                <RequestList key={tab} view={tab} onPage={setPage} />
              </Box>
            </Stack>
          )}
        </Stack>
      </Container>
    </Box>
  );
}
