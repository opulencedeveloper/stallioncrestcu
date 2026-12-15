import { useCallback, useEffect, useRef, useState } from "react";
import { ACCOUNT_API } from "@/constants/account";
import { useHttp } from "@/hooks/useHttp";
import { TransactionPage } from "@/types/account";

// An account's history for the filters in `query`, and the pages after it.
export function useTransactions(accountId: string, query: string) {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const key = `${accountId}?${query}`;
  const [loaded, setLoaded] = useState<{ key: string; page: TransactionPage } | null>(null);
  // Filters can change while an answer is on its way: an answer to older
  // filters is dropped.
  const latest = useRef(key);

  const load = useCallback(
    (cursor?: number) => {
      latest.current = key;
      return sendHttpRequest({
        requestConfig: { url: ACCOUNT_API.TRANSACTIONS(accountId), method: "GET", params: { ...Object.fromEntries(new URLSearchParams(query)), ...(cursor && { cursor }) } },
        successRes: (res) => {
          if (latest.current !== key) return;
          const page = res.data.data as TransactionPage;
          setLoaded((before) =>
            cursor && before?.key === key && before.page.nextCursor === cursor
              ? { key, page: { ...page, transactions: [...before.page.transactions, ...page.transactions] } }
              : cursor
                ? before
                : { key, page },
          );
        },
      });
    },
    [accountId, key, query, sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  const page = loaded?.key === key ? loaded.page : null;
  return {
    page,
    // Kept while new filters load, so the form doesn't lose its choices.
    types: loaded?.page.types ?? [],
    isLoading,
    error,
    reload: () => load(),
    loadMore: () => page?.nextCursor && load(page.nextCursor),
  };
}
