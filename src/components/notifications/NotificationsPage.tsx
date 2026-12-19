"use client";

import NotificationsNoneRounded from "@mui/icons-material/NotificationsNoneRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Card from "@mui/material/Card";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useState } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import EmptyState from "@/components/shared/EmptyState";
import LoadError from "@/components/shared/LoadError";
import { NOTIFICATION_API } from "@/constants/notifications";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { announceUnread } from "@/hooks/useUnreadCount";
import { notificationsContent as t } from "@/resources/notifications";
import { MemberNotification, NotificationPage } from "@/types/notification";
import { formatEventTime } from "@/utils/date";

// The notification center (D55): newest first, 20 at a time.
export default function NotificationsPage() {
  const loader = useHttp();
  const marker = useHttp();
  const { sendHttpRequest } = loader;
  const [items, setItems] = useState<MemberNotification[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    (before: string | null = null, focusAt: number | null = null) =>
      sendHttpRequest({
        requestConfig: { url: NOTIFICATION_API.LIST, method: "GET", params: before ? { before } : undefined },
        successRes: (res) => {
          const page = res.data.data as NotificationPage;
          setItems((shown) => (before && shown ? [...shown, ...page.notifications] : page.notifications));
          setNextCursor(page.nextCursor);
          setUnreadCount(page.unreadCount);
          announceUnread(page.unreadCount);
          // After "Show more", the focus goes to the first row it added.
          if (focusAt !== null) requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-row="${focusAt}"] a`)?.focus());
        },
      }),
    [sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  const showMore = () => load(nextCursor, items?.length ?? 0);

  // Only what was there when the list was read: one that arrives meanwhile
  // stays unread.
  const markAll = () =>
    marker.sendHttpRequest({
      requestConfig: { url: NOTIFICATION_API.READ_ALL, method: "POST", body: { through: items?.[0]?.id } },
      successRes: (res) => {
        const { unreadCount: left } = res.data.data as { unreadCount: number };
        setItems((shown) => shown?.map((item) => ({ ...item, isRead: true })) ?? null);
        setUnreadCount(left);
        announceUnread(left);
        setNotice(t.allRead);
      },
    });

  return (
    <MemberPage>
      <Stack spacing={1}>
        <Typography variant="h1">{t.title}</Typography>
        <Typography color="textSecondary">{t.intro}</Typography>
      </Stack>
      {notice && (
        <Alert severity="success" role="status" data-testid="notifications-notice">
          {notice}
        </Alert>
      )}
      {marker.error && (
        <Alert severity="error" role="alert">
          {marker.error}
        </Alert>
      )}
      {loader.error && <LoadError message={loader.error} onRetry={() => load(items?.length ? nextCursor : null)} />}
      {!items && !loader.error && <RowsSkeleton label={t.loading} />}
      {items?.length === 0 && <EmptyState icon={<NotificationsNoneRounded />} text={t.empty} testId="notifications-empty" />}
      {items && items.length > 0 && (
        <>
          {unreadCount > 0 && (
            <Button variant="outlined" onClick={markAll} disabled={marker.isLoading} sx={{ alignSelf: { sm: "flex-start" } }} data-testid="mark-all-read">
              {marker.isLoading ? t.marking : t.markAll}
            </Button>
          )}
          <Card>
            <Box component="ul" aria-label={t.title} data-testid="notification-list" sx={{ listStyle: "none", m: 0, p: 0 }}>
              {items.map((item, index) => (
                <Box component="li" key={item.id} data-testid="notification-item" data-read={item.isRead} data-kind={item.kind} data-row={index} sx={{ borderTop: index ? 1 : 0, borderColor: "outlineVariant" }}>
                  <ButtonBase
                    href={ROUTES.NOTIFICATION(item.id)}
                    sx={{ display: "block", width: "100%", textAlign: "left", px: { xs: 2, sm: 3 }, py: 1.5, minHeight: 48, "&:hover": { bgcolor: "action.hover" }, "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: -3 } }}
                  >
                    <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                      <Typography component="span" sx={{ fontWeight: item.isRead ? 500 : 700, overflowWrap: "anywhere" }}>
                        {item.title}
                      </Typography>
                      <Chip size="small" label={item.isRead ? t.read : t.unread} color={item.isRead ? "default" : "secondary"} variant={item.isRead ? "outlined" : "filled"} />
                    </Stack>
                    <Typography component="span" variant="body2" color="textSecondary" sx={{ display: "block", mt: 0.5 }}>
                      {formatEventTime(item.createdAt)}
                    </Typography>
                  </ButtonBase>
                </Box>
              ))}
            </Box>
          </Card>
          {nextCursor && (
            <Button variant="outlined" onClick={showMore} disabled={loader.isLoading} sx={{ alignSelf: { sm: "flex-start" } }}>
              {loader.isLoading ? t.loadingMore : t.showMore}
            </Button>
          )}
        </>
      )}
    </MemberPage>
  );
}
