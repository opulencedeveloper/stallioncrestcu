import { useCallback, useEffect, useState } from "react";
import { useHttp } from "@/hooks/useHttp";

// One thing read from the API by its address. `isMissing` is the API's one
// 404 for "doesn't exist" and "isn't yours".
export function useAccountData<T>(url: string) {
  const { error, sendHttpRequest } = useHttp();
  const [loaded, setLoaded] = useState<{ url: string; data: T | null } | null>(null);

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url, method: "GET" },
        successRes: (res) => setLoaded({ url, data: res.data.data as T }),
        errorRes: (res) => {
          if (res.status !== 404) return;
          setLoaded({ url, data: null });
          return false;
        },
      }),
    [sendHttpRequest, url],
  );

  useEffect(() => {
    load();
  }, [load]);

  // Never what another address answered.
  const current = loaded?.url === url ? loaded : null;
  return { data: current?.data ?? null, isMissing: current !== null && current.data === null, error, load };
}
