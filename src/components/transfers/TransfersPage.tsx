"use client";

import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import SearchOffRounded from "@mui/icons-material/SearchOffRounded";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import BackLink from "@/components/shared/BackLink";
import EmptyState from "@/components/shared/EmptyState";
import LoadError from "@/components/shared/LoadError";
import TransferFilters from "@/components/transfers/TransferFilters";
import TransferRows from "@/components/transfers/TransferRows";
import { ROUTES } from "@/constants/routes";
import { TRANSFER_FILTERS } from "@/constants/transfers";
import { useTransfers } from "@/hooks/useTransfers";
import { transfersContent as t } from "@/resources/external-transfers";
import { keepParams } from "@/utils/transaction-filters";

export default function TransfersPage() {
  const router = useRouter();
  const pathname = usePathname();
  const query = keepParams(useSearchParams().toString(), TRANSFER_FILTERS);
  const { page, isLoading, error, reload, loadMore } = useTransfers(query);

  const apply = (next: string) => {
    if (next !== query) router.push(next ? `${pathname}?${next}` : pathname, { scroll: false });
  };

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.MOVE_MONEY} label={t.moveMoney} />
        <Typography variant="h1">{t.title}</Typography>
        <Typography color="textSecondary">{t.intro}</Typography>
      </Stack>
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack spacing={3}>
            <TransferFilters key={query} query={query} onApply={apply} />
            {error && <LoadError message={error} onRetry={page?.nextCursor ? loadMore : reload} />}
            {!page && !error && <RowsSkeleton label={t.loading} />}
            {page?.transfers.length === 0 && (
              <EmptyState
                testId="transfers-empty"
                icon={query ? <SearchOffRounded /> : <ReceiptLongRounded />}
                text={query ? t.none : t.empty}
                action={query ? undefined : <Button variant="outlined" href={ROUTES.MOVE_MONEY}>{t.moveMoney}</Button>}
              />
            )}
            {page && page.transfers.length > 0 && <TransferRows transfers={page.transfers} label={t.title} />}
            {page?.nextCursor && (
              <Button variant="outlined" onClick={loadMore} disabled={isLoading} sx={{ alignSelf: { xs: "stretch", sm: "center" } }}>
                {isLoading ? t.loadingMore : t.showMore}
              </Button>
            )}
          </Stack>
        </CardContent>
      </Card>
    </MemberPage>
  );
}
