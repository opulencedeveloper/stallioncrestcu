"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { NOTIFICATION_API, UNREAD_CHANGED_EVENT, UNREAD_REFRESH_MS } from "@/constants/notifications";
import { useHttp } from "@/hooks/useHttp";

// The bell's count (D55): on each page, every minute while it stays open,
// and at once when this page marks something read. A failed read keeps
// the last count: the bell is never an error message.
export function useUnreadCount() {
  const { sendHttpRequest } = useHttp();
  const pathname = usePathname();
  const [count, setCount] = useState<number | null>(null);

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url: NOTIFICATION_API.UNREAD_COUNT, method: "GET" },
        successRes: (res) => setCount((res.data.data as { unreadCount: number }).unreadCount),
        errorRes: () => false,
        noAnswer: () => false,
      }),
    [sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load, pathname]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, UNREAD_REFRESH_MS);
    const onChanged = (event: Event) => {
      const next = (event as CustomEvent<number | undefined>).detail;
      if (typeof next === "number") setCount(next);
      else load();
    };
    window.addEventListener(UNREAD_CHANGED_EVENT, onChanged);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(UNREAD_CHANGED_EVENT, onChanged);
    };
  }, [load]);

  return count;
}

// Tells the bell the new count (or to ask again).
export function announceUnread(count?: number) {
  window.dispatchEvent(new CustomEvent(UNREAD_CHANGED_EVENT, { detail: count }));
}
