"use client";

import ReceiptLongRounded from "@mui/icons-material/ReceiptLongRounded";
import { useCallback, useEffect, useState } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import TransactionRows from "@/components/accounts/TransactionRows";
import EmptyState from "@/components/shared/EmptyState";
import LoadError from "@/components/shared/LoadError";
import { ACCOUNT_API, RECENT_TRANSACTIONS } from "@/constants/account";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { dashboardContent as t } from "@/resources/dashboard";
import { Account, RecentTransaction, TransactionPage } from "@/types/account";

// The newest rows over all accounts: the newest few of each, together.
export default function RecentTransactions({ accounts, hidden }: { accounts: Account[]; hidden: boolean }) {
  const { error, sendHttpRequest } = useHttp();
  const [rows, setRows] = useState<Record<string, RecentTransaction[]>>({});

  const load = useCallback(
    () =>
      Promise.all(
        accounts.map((account) =>
          sendHttpRequest({
            requestConfig: { url: ACCOUNT_API.TRANSACTIONS(account.id), method: "GET", params: { limit: RECENT_TRANSACTIONS } },
            successRes: (res) => {
              const accountName = `${accountNames[account.type]} ${account.maskedNumber}`;
              const recent = (res.data.data as TransactionPage).transactions.map((row) => ({ ...row, accountName }));
              setRows((before) => ({ ...before, [account.id]: recent }));
            },
          }),
        ),
      ),
    [accounts, sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <LoadError message={error} onRetry={load} />;
  if (!accounts.every((account) => rows[account.id])) return <RowsSkeleton label={t.recentLoading} rows={3} />;
  const recent = accounts
    .flatMap((account) => rows[account.id])
    .sort((a, b) => b.postedAt.localeCompare(a.postedAt) || b.effectiveDate.localeCompare(a.effectiveDate))
    .slice(0, RECENT_TRANSACTIONS);
  if (!recent.length) return <EmptyState testId="recent-empty" icon={<ReceiptLongRounded />} text={t.recentEmpty} />;
  return <TransactionRows transactions={recent} label={t.recentTitle} hidden={hidden} listOnly />;
}
