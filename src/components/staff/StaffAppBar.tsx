"use client";

import LogoutRounded from "@mui/icons-material/LogoutRounded";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Toolbar from "@mui/material/Toolbar";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import CheckDepositsNavItem from "@/components/staff/CheckDepositsNavItem";
import { STAFF_CHECK_API } from "@/components/staff/check-deposits/api";
import Logo from "@/components/shared/Logo";
import { STAFF_API } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { staffDepositContent as d } from "@/resources/check-deposits";
import { staffHomeContent as t, staffRoleLabel } from "@/resources/staff";
import { StaffProfile, StaffTools } from "@/types/security";
import { StaffRole } from "@/utils/enum";

// One destination; it stays marked on every page under it.
function NavItem({ href, label, testId, pathname }: { href: string; label: string; testId: string; pathname: string }) {
  const isCurrent = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Button href={href} aria-current={isCurrent ? "page" : undefined} data-testid={testId} sx={{ px: { xs: 1, sm: 2 }, fontWeight: isCurrent ? 700 : 500 }}>
      {label}
    </Button>
  );
}

// The staff console's top bar, with the destinations the role may use
// (design.md §7, Phase 6A and 6B): Home, then Members, Check deposits,
// Reversals, Cash (Phase 7C), Disputes and Audit log for the roles that hold them, as
// /staff/me's tools say.
export default function StaffAppBar() {
  const { isLoading, sendHttpRequest } = useHttp();
  const { sendHttpRequest: askProfile } = useHttp();
  const { sendHttpRequest: askWaiting } = useHttp();
  const pathname = usePathname() ?? "";
  // What the role may use. Check deposits: only then is the count asked
  // for (a support user would get a 403 on every page).
  const [tools, setTools] = useState<StaffTools | null>(null);
  // Shown in the chip beside STAFF once known (Phase 7A, owner 2026-12-21).
  const [role, setRole] = useState<StaffRole | null>(null);
  const reviews = Boolean(tools?.checkDeposits);
  // Null: not shown (no permission, or not known yet).
  const [waiting, setWaiting] = useState<number | null>(null);

  useEffect(() => {
    askProfile({
      requestConfig: { url: STAFF_API.ME, method: "GET" },
      successRes: (res) => {
        const profile = res.data.data as StaffProfile;
        setTools(profile.tools);
        setRole(profile.role);
      },
      errorRes: () => false,
      noAnswer: () => false,
    });
  }, [askProfile]);

  useEffect(() => {
    if (!reviews) return;
    askWaiting({
      requestConfig: { url: STAFF_CHECK_API.WAITING, method: "GET" },
      successRes: (res) => setWaiting((res.data.data as { waiting: number }).waiting),
      errorRes: () => false,
      noAnswer: () => false,
    });
  }, [askWaiting, pathname, reviews]);

  // On a phone the bar takes several rows, as many as the role's
  // destinations need: focus and the skip link stop below its real height,
  // not the theme's 72 px for a one-row bar (OPS-005, 2026-12-21).
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const html = document.documentElement;
    const observer = new ResizeObserver(() => {
      if (bar.current) html.style.scrollPaddingTop = `${bar.current.offsetHeight + 8}px`;
    });
    if (bar.current) observer.observe(bar.current);
    return () => {
      observer.disconnect();
      html.style.scrollPaddingTop = "";
    };
  }, []);

  const signOut = () => {
    // Ends only the staff session: a member signed in here stays signed in.
    const done = () => window.location.replace(ROUTES.STAFF_SIGN_IN);
    sendHttpRequest({ requestConfig: { url: STAFF_API.SIGN_OUT, method: "POST" }, successRes: done, errorRes: () => (done(), false) });
  };

  return (
    <AppBar
      ref={bar}
      position="sticky"
      color="inherit"
      elevation={0}
      sx={{ top: 0, bgcolor: "background.paper", borderBottom: 1, borderColor: "outlineVariant" }}
    >
      <Container maxWidth="lg">
        <Toolbar disableGutters sx={{ minHeight: 64, gap: { xs: 1, sm: 2 }, flexWrap: { xs: "wrap", md: "nowrap" }, py: { xs: 1, md: 0 } }}>
          <Link
            underline="none"
            href={ROUTES.STAFF_HOME}
            aria-label={t.homeLabel}
            sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, borderRadius: 1 }}
          >
            <Logo size="small" />
          </Link>
          <Chip label={role ? `${t.chip} · ${staffRoleLabel(role)}` : t.chip} color="primary" size="small" data-testid="staff-chip" />
          {/* On phones and tablets the destinations take a row of their own, below the logo and Sign out. */}
          <Box component="nav" aria-label={t.navLabel} sx={{ display: "flex", flexWrap: "wrap", gap: { xs: 0, sm: 1 }, minWidth: 0, order: { xs: 3, md: 0 }, width: { xs: "100%", md: "auto" } }}>
            <Button href={ROUTES.STAFF_HOME} aria-current={pathname === ROUTES.STAFF_HOME ? "page" : undefined} sx={{ px: { xs: 1, sm: 2 }, fontWeight: pathname === ROUTES.STAFF_HOME ? 700 : 500 }}>
              {d.home}
            </Button>
            {tools?.members && (
              <Button
                href={ROUTES.STAFF_MEMBERS}
                aria-current={pathname.startsWith(ROUTES.STAFF_MEMBERS) ? "page" : undefined}
                data-testid="staff-nav-members"
                sx={{ px: { xs: 1, sm: 2 }, fontWeight: pathname.startsWith(ROUTES.STAFF_MEMBERS) ? 700 : 500 }}
              >
                {t.membersTool}
              </Button>
            )}
            {waiting !== null && <CheckDepositsNavItem waiting={waiting} isCurrent={pathname.startsWith(ROUTES.STAFF_CHECK_DEPOSITS)} />}
            {/* Phase 6B: only what the role holds (design.md §7). */}
            {tools?.reversals && <NavItem href={ROUTES.STAFF_REVERSALS} label={t.reversalsTool} testId="staff-nav-reversals" pathname={pathname} />}
            {tools?.cash && <NavItem href={ROUTES.STAFF_CASH} label={t.cashTool} testId="staff-nav-cash" pathname={pathname} />}
            {tools?.disputes && <NavItem href={ROUTES.STAFF_DISPUTES} label={t.disputesTool} testId="staff-nav-disputes" pathname={pathname} />}
            {tools?.audit && <NavItem href={ROUTES.STAFF_AUDIT} label={t.auditTool} testId="staff-nav-audit" pathname={pathname} />}
          </Box>
          <Button variant="outlined" startIcon={<LogoutRounded />} onClick={signOut} disabled={isLoading} sx={{ ml: "auto", px: { xs: 1.5, sm: 3 } }}>
            {isLoading ? t.signingOut : t.signOut}
          </Button>
        </Toolbar>
      </Container>
    </AppBar>
  );
}
