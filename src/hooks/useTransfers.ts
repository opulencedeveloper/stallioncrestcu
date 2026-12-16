import { useCallback, useEffect, useRef, useState } from "react";
import { TRANSFER_API } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { TransferPage } from "@/types/transfer";

// The member's transfers for the filters in `query`, and the pages after.
export function useTransfers(query: string) {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [loaded, setLoaded] = useState<{ query: string; page: TransferPage } | null>(null);
  // An answer to older filters is dropped.
  const latest = useRef(query);

  const load = useCallback(
    (cursor?: string) => {
      latest.current = query;
      return sendHttpRequest({
        requestConfig: { url: TRANSFER_API.LIST, method: "GET", params: { ...Object.fromEntries(new URLSearchParams(query)), ...(cursor && { cursor }) } },
        successRes: (res) => {
          if (latest.current !== query) return;
          const page = res.data.data as TransferPage;
          setLoaded((before) => {
            if (!cursor) return { query, page };
            if (before?.query !== query || before.page.nextCursor !== cursor) return before;
            return { query, page: { ...page, transfers: [...before.page.transfers, ...page.transfers] } };
          });
        },
      });
    },
    [query, sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  const page = loaded?.query === query ? loaded.page : null;
  return { page, isLoading, error, reload: () => load(), loadMore: () => page?.nextCursor && load(page.nextCursor) };
}
