"use client";

import NotificationsRounded from "@mui/icons-material/NotificationsRounded";
import Badge from "@mui/material/Badge";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import { usePathname } from "next/navigation";
import { ROUTES } from "@/constants/routes";
import { notificationsContent as t } from "@/resources/notifications";

// The bell (D55): the unread count in a badge, and the same count in its
// name, "3 unread notifications". In the top bar it is an icon button with
// that name; in the desktop sidebar a button that shows those words, so
// its name is exactly what it shows (WCAG 2.5.3) (owner, 2026-12-19).
export default function NotificationBell({ count, wide = false }: { count: number | null; wide?: boolean }) {
  const pathname = usePathname();
  const isCurrent = pathname === ROUTES.NOTIFICATIONS || pathname.startsWith(`${ROUTES.NOTIFICATIONS}/`);
  const label = t.bell(count ?? 0);
  const icon = (
    <Badge badgeContent={count ?? 0} color="error" max={99} overlap="circular" aria-hidden="true">
      <NotificationsRounded />
    </Badge>
  );
  if (wide) {
    return (
      <Button
        href={ROUTES.NOTIFICATIONS}
        aria-current={isCurrent ? "page" : undefined}
        data-testid="notification-bell"
        data-count={count ?? ""}
        variant={isCurrent ? "contained" : "text"}
        color="primary"
        startIcon={icon}
        sx={{ justifyContent: "flex-start", minHeight: 48, px: 2, gap: 0.5 }}
      >
        {label}
      </Button>
    );
  }
  return (
    <IconButton href={ROUTES.NOTIFICATIONS} aria-label={label} aria-current={isCurrent ? "page" : undefined} data-testid="notification-bell" data-count={count ?? ""} sx={{ width: 48, height: 48, color: isCurrent ? "primary.dark" : "text.secondary" }}>
      {icon}
    </IconButton>
  );
}
