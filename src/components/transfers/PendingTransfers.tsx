"use client";

import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import LoadError from "@/components/shared/LoadError";
import TransferRows from "@/components/transfers/TransferRows";
import { TRANSFER_API } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { transfersContent as t } from "@/resources/external-transfers";
import { Transfer } from "@/types/transfer";

// What is still on its way on this account: why its current and available
// balances are different. Nothing at all when there is none.
export default function PendingTransfers({ accountId, hasHolds }: { accountId: string; hasHolds: boolean }) {
  const { data, error, load } = useAccountData<{ transfers: Transfer[] }>(TRANSFER_API.PENDING(accountId));
  if (!error && (data ? data.transfers.length === 0 : !hasHolds)) return null;
  return (
    <Card component="section" aria-labelledby="pending-title" data-testid="pending-transfers">
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack spacing={2}>
          <div>
            <Typography id="pending-title" variant="h2" sx={{ fontSize: "1.375rem" }}>{t.pendingTitle}</Typography>
            <Typography variant="body2" color="textSecondary">{t.pendingIntro}</Typography>
          </div>
          {error && <LoadError message={error} onRetry={load} />}
          {!data && !error && <RowsSkeleton label={t.pendingLoading} rows={1} />}
          {data && <TransferRows transfers={data.transfers} label={t.pendingTitle} />}
        </Stack>
      </CardContent>
    </Card>
  );
}
