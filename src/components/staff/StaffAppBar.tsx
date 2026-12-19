"use client";

import LogoutRounded from "@mui/icons-material/LogoutRounded";
import AppBar from "@mui/material/AppBar";
import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Toolbar from "@mui/material/Toolbar";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { STAFF_CHECK_API } from "@/components/staff/check-deposits/api";
import Logo from "@/components/shared/Logo";
import { STAFF_API } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { staffDepositContent as d } from "@/resources/check-deposits";
import { staffHomeContent as t } from "@/resources/staff";

// The staff console's top bar, with the destinations that exist: Home, and
// Check deposits for staff who review them (design.md §7, Phase 5B).
export default function StaffAppBar() {
  const { isLoading, sendHttpRequest } = useHttp();
  const { sendHttpRequest: askWaiting } = useHttp();
  const pathname = usePathname() ?? "";
  // Null: not shown (no permission, or not known yet).
  const [waiting, setWaiting] = useState<number | null>(null);

  useEffect(() => {
    askWaiting({
      requestConfig: { url: STAFF_CHECK_API.WAITING, method: "GET" },
      successRes: (res) => setWaiting((res.data.data as { waiting: number }).waiting),
      // 403: this role doesn't review check deposits; no item, no message.
      errorRes: () => false,
      noAnswer: () => false,
    });
  }, [askWaiting, pathname]);

  const signOut = () => {
    // Ends only the staff session: a member signed in here stays signed in.
    const done = () => window.location.replace(ROUTES.STAFF_SIGN_IN);
    sendHttpRequest({ requestConfig: { url: STAFF_API.SIGN_OUT, method: "POST" }, successRes: done, errorRes: () => (done(), false) });
  };

  return (
    <AppBar
      position="sticky"
      color="inherit"
      elevation={0}
      sx={{ top: 0, bgcolor: "background.paper", borderBottom: 1, borderColor: "outlineVariant" }}
    >
      <Container maxWidth="lg">
        <Toolbar disableGutters sx={{ minHeight: 64, gap: { xs: 1, sm: 2 } }}>
          <Link
            underline="none"
            href={ROUTES.STAFF_HOME}
            aria-label={t.homeLabel}
            sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, borderRadius: 1 }}
          >
            <Logo size="small" />
          </Link>
          <Chip label={t.chip} color="primary" size="small" data-testid="staff-chip" />
          <Box component="nav" aria-label={t.navLabel} sx={{ display: "flex", gap: { xs: 0, sm: 1 }, minWidth: 0 }}>
            <Button href={ROUTES.STAFF_HOME} aria-current={pathname === ROUTES.STAFF_HOME ? "page" : undefined} sx={{ px: { xs: 1, sm: 2 }, fontWeight: pathname === ROUTES.STAFF_HOME ? 700 : 500 }}>
              {d.home}
            </Button>
            {waiting !== null && (
              <Button
                href={ROUTES.STAFF_CHECK_DEPOSITS}
                aria-current={pathname.startsWith(ROUTES.STAFF_CHECK_DEPOSITS) ? "page" : undefined}
                aria-label={d.navWaiting(waiting)}
                data-testid="staff-nav-deposits"
                sx={{ px: { xs: 1, sm: 2 }, fontWeight: pathname.startsWith(ROUTES.STAFF_CHECK_DEPOSITS) ? 700 : 500 }}
              >
                <Badge badgeContent={waiting} color="error" max={99} sx={{ "& .MuiBadge-badge": { right: -10 } }}>
                  <span>{d.nav}</span>
                </Badge>
              </Button>
            )}
          </Box>
          <Button variant="outlined" startIcon={<LogoutRounded />} onClick={signOut} disabled={isLoading} sx={{ ml: "auto", px: { xs: 1.5, sm: 3 } }}>
            {isLoading ? t.signingOut : t.signOut}
          </Button>
        </Toolbar>
      </Container>
    </AppBar>
  );
}
