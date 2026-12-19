"use client";

import NotificationsNoneRounded from "@mui/icons-material/NotificationsNoneRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useState } from "react";
import SecuritySection from "@/components/security/SecuritySection";
import { SECURITY_API } from "@/constants/auth";
import { useHttp } from "@/hooks/useHttp";
import { announceUnread } from "@/hooks/useUnreadCount";
import { securityContent as t } from "@/resources/security";
import { SecurityAlert, SecurityAlertsProps } from "@/types/security";

const timeFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

// MEM-008. Everything else is in the notification center (D55).
export default function SecurityAlerts({ changes }: SecurityAlertsProps) {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [alerts, setAlerts] = useState<SecurityAlert[] | null>(null);

  const refresh = useCallback(
    () =>
      sendHttpRequest({
        // Only the sign-in and security ones: the rest are in the
        // notification center (D55).
        requestConfig: { url: SECURITY_API.ALERTS, method: "GET", params: { scope: "security" } },
        successRes: (res) => setAlerts((res.data.data as { notifications: SecurityAlert[] }).notifications),
      }),
    [sendHttpRequest],
  );

  useEffect(() => {
    refresh();
  }, [refresh, changes]);

  const unread = alerts?.filter((alert) => !alert.isRead).map((alert) => alert.id) ?? [];

  // Only what is on the screen: an alert that arrives meanwhile stays new.
  const markRead = () =>
    sendHttpRequest({
      requestConfig: { url: SECURITY_API.ALERTS_READ, method: "POST", body: { ids: unread } },
      successRes: (res) => {
        announceUnread((res.data.data as { unreadCount: number }).unreadCount);
        refresh();
      },
    });

  return (
    <SecuritySection id="alerts" title={t.alertsTitle} intro={t.alertsIntro}>
      {error && (
        <Alert severity="error" role="alert" action={<Button color="inherit" onClick={refresh}>{t.tryAgain}</Button>}>
          {error}
        </Alert>
      )}
      {!alerts && !error && (
        <Stack spacing={1} role="status" aria-label={t.alertsLoading} aria-busy="true">
          <Skeleton variant="rounded" height={72} />
          <Skeleton variant="rounded" height={72} />
        </Stack>
      )}
      {alerts?.length === 0 && (
        <Stack direction="row" spacing={2} data-testid="alerts-empty" sx={{ alignItems: "center" }}>
          <NotificationsNoneRounded aria-hidden="true" color="primary" />
          <Typography>{t.alertsEmpty}</Typography>
        </Stack>
      )}
      {alerts && alerts.length > 0 && (
        <Box component="ul" data-testid="alerts-list" sx={{ listStyle: "none", m: 0, p: 0 }}>
          {alerts.map((alert) => (
            <Box component="li" key={alert.id} data-testid="alert-item" data-read={alert.isRead} sx={{ py: 1.5, borderTop: 1, borderColor: "outlineVariant" }}>
              <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                <Typography variant="h3" sx={{ fontSize: "1rem", fontWeight: alert.isRead ? 500 : 700 }}>
                  {alert.title}
                </Typography>
                {!alert.isRead && <Chip size="small" color="secondary" label={t.unread} />}
              </Stack>
              <Typography variant="body2" sx={{ mt: 0.5 }}>
                {alert.body}
              </Typography>
              <Typography variant="body2" color="textSecondary">
                {timeFormat.format(new Date(alert.createdAt))}
              </Typography>
            </Box>
          ))}
        </Box>
      )}
      {unread.length > 0 && (
        <Button variant="outlined" onClick={markRead} disabled={isLoading} sx={{ alignSelf: { sm: "flex-start" } }}>
          {t.markRead}
        </Button>
      )}
    </SecuritySection>
  );
}
