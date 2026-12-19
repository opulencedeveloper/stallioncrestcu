"use client";

import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useEffect, useRef } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import BackLink from "@/components/shared/BackLink";
import LoadError from "@/components/shared/LoadError";
import { NOTIFICATION_API } from "@/constants/notifications";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { useHttp } from "@/hooks/useHttp";
import { announceUnread } from "@/hooks/useUnreadCount";
import { notificationLinks, notificationsContent as t } from "@/resources/notifications";
import { MemberNotification } from "@/types/notification";
import { formatEventTime } from "@/utils/date";
import { notificationHref } from "@/utils/notifications";

// One notification (D55). Opening it marks it read; reading it changes
// nothing, so the mark is its own request.
export default function NotificationDetailPage({ id }: { id: string }) {
  const { data, isMissing, error, load } = useAccountData<{ notification: MemberNotification }>(NOTIFICATION_API.DETAIL(id));
  const { sendHttpRequest } = useHttp();
  const marked = useRef<string | null>(null);
  const notification = data?.notification ?? null;

  useEffect(() => {
    if (!notification || notification.isRead || marked.current === notification.id) return;
    marked.current = notification.id;
    sendHttpRequest({
      requestConfig: { url: NOTIFICATION_API.READ, method: "POST", body: { ids: [notification.id] } },
      successRes: (res) => announceUnread((res.data.data as { unreadCount: number }).unreadCount),
      errorRes: () => false,
      noAnswer: () => false,
    });
  }, [notification, sendHttpRequest]);

  if (isMissing) return <NotFoundMessage />;
  const href = notification ? notificationHref(notification.link) : null;

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.NOTIFICATIONS} label={t.all} />
        {error && <LoadError message={error} onRetry={load} />}
        {!notification && !error && <RowsSkeleton label={t.loadingOne} rows={2} />}
        {notification && (
          <Typography variant="h1" sx={{ overflowWrap: "anywhere" }} data-testid="notification-title">
            {notification.title}
          </Typography>
        )}
      </Stack>
      {notification && (
        <Card>
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack spacing={2}>
              <Typography color="textSecondary">{formatEventTime(notification.createdAt)}</Typography>
              <Typography data-testid="notification-body" sx={{ overflowWrap: "anywhere" }}>
                {notification.body}
              </Typography>
              {href && notification.link && (
                <Button variant="outlined" href={href} sx={{ alignSelf: { sm: "flex-start" } }} data-testid="notification-link">
                  {notificationLinks[notification.link.type]}
                </Button>
              )}
            </Stack>
          </CardContent>
        </Card>
      )}
    </MemberPage>
  );
}
