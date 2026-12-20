"use client";

import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import SearchOffRounded from "@mui/icons-material/SearchOffRounded";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ExportLink from "@/components/accounts/ExportLink";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import TransactionFilters from "@/components/accounts/TransactionFilters";
import TransactionRows from "@/components/accounts/TransactionRows";
import EmptyState from "@/components/shared/EmptyState";
import LoadError from "@/components/shared/LoadError";
import { EXPORT_FAILED_PARAM } from "@/constants/account";
import { useTransactions } from "@/hooks/useTransactions";
import { transactionsContent as t } from "@/resources/accounts";
import { TransactionsProps } from "@/types/account";
import { filterQuery } from "@/utils/transaction-filters";

// The member's history; staff see the same one, read only, through their
// own address and without the download (D68).
export default function Transactions({ accountId, historyUrl, canExport = true, marks }: TransactionsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = filterQuery(params.toString());
  const { page, types, isLoading, error, reload, loadMore } = useTransactions(accountId, query, historyUrl);

  const apply = (next: string) => {
    if (next !== query) router.push(next ? `${pathname}?${next}` : pathname, { scroll: false });
  };

  return (
    <Card component="section" aria-labelledby="transactions-title">
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          <Typography id="transactions-title" variant="h2" sx={{ fontSize: "1.375rem" }}>
            {t.title}
          </Typography>
          {params.has(EXPORT_FAILED_PARAM) && (
            <Alert severity="warning" role="status" data-testid="export-failed">
              {t.exportFailed}
            </Alert>
          )}
          <TransactionFilters query={query} types={types} onApply={apply} />
          {error && <LoadError message={error} onRetry={page?.nextCursor ? loadMore : reload} />}
          {!page && !error && <RowsSkeleton label={t.loading} />}
          {page && page.transactions.length === 0 && (
            <EmptyState
              testId="transactions-empty"
              icon={query ? <SearchOffRounded /> : <ReceiptLongRounded />}
              text={query ? t.none : t.noneYet}
            />
          )}
          {page && page.transactions.length > 0 && (
            <>
              <Stack direction="row" useFlexGap sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                <Typography color="textSecondary" role="status" data-testid="transactions-shown">
                  {t.shown(page.transactions.length, page.matchCount)}
                </Typography>
                {canExport && <ExportLink accountId={accountId} query={query} matchCount={page.matchCount} exportLimit={page.exportLimit} />}
              </Stack>
              <TransactionRows transactions={page.transactions} label={t.title} marks={marks} />
              {page.nextCursor && (
                <Button variant="outlined" onClick={loadMore} disabled={isLoading} sx={{ alignSelf: { xs: "stretch", sm: "center" } }}>
                  {isLoading ? t.loadingMore : t.showMore}
                </Button>
              )}
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
