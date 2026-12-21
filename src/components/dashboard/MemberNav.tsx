"use client";

import AccountBalanceWalletRounded from "@mui/icons-material/AccountBalanceWalletRounded";
import CreditCardRounded from "@mui/icons-material/CreditCardRounded";
import HomeRounded from "@mui/icons-material/HomeRounded";
import ShieldRounded from "@mui/icons-material/ShieldRounded";
import SwapHorizRounded from "@mui/icons-material/SwapHorizRounded";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Link from "@mui/material/Link";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import SignOutButton from "@/components/dashboard/SignOutButton";
import NotificationBell from "@/components/notifications/NotificationBell";
import Logo from "@/components/shared/Logo";
import { ROUTES } from "@/constants/routes";
import { useMemberProfile } from "@/hooks/useMemberProfile";
import { useUnreadCount } from "@/hooks/useUnreadCount";
import { memberNavContent as t } from "@/resources/dashboard";
import { bottomNavHeightPx, shapeTokens, sideNavWidthPx } from "@/theme/tokens";
import { maskEmail } from "@/utils/form";

const ITEMS = [
  { ...t.items.home, Icon: HomeRounded },
  { ...t.items.accounts, Icon: AccountBalanceWalletRounded },
  { ...t.items.moveMoney, Icon: SwapHorizRounded },
  { ...t.items.cards, Icon: CreditCardRounded },
  { ...t.items.security, Icon: ShieldRounded },
];

const focusInside = { "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: -3 } };

function HomeLink() {
  return (
    <Link
      underline="none"
      href={ROUTES.DASHBOARD}
      aria-label={t.homeLabel}
      sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, borderRadius: 1, "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: 2 } }}
    >
      <Logo size="small" />
    </Link>
  );
}

// A signed-in member's navigation (design.md §7): a bar at the bottom on
// phones, a rail on tablets, a sidebar on desktop. One list, laid out by
// width. The page makes room for it through the two CSS variables set in
// the theme.
export default function MemberNav() {
  const pathname = usePathname();
  const { profile, load } = useMemberProfile();
  const unread = useUnreadCount();

  useEffect(() => {
    load();
  }, [load]);

  // A page the browser kept whole and brings back with the Back button may
  // be from before a sign-out: gone at once, and asked for again.
  useEffect(() => {
    const onShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      document.documentElement.hidden = true;
      window.location.reload();
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  return (
    <>
      <AppBar
        position="sticky"
        color="inherit"
        elevation={0}
        data-screen-only=""
        sx={{ display: { lg: "none" }, top: 0, bgcolor: "background.paper", borderBottom: 1, borderColor: "outlineVariant" }}
      >
        {/* One row; at 200% text on a phone the buttons go below the logo. */}
        <Toolbar disableGutters sx={{ minHeight: 64, px: { xs: 2, sm: 3 }, flexWrap: "wrap", justifyContent: "space-between" }}>
          <HomeLink />
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <NotificationBell count={unread} />
            <SignOutButton />
          </Box>
        </Toolbar>
      </AppBar>

      <Box
        data-member-nav=""
        data-screen-only=""
        sx={{
          position: "fixed",
          zIndex: "appBar",
          bottom: 0,
          left: 0,
          display: "flex",
          width: { xs: "100%", sm: sideNavWidthPx.rail, lg: sideNavWidthPx.sidebar },
          height: { xs: bottomNavHeightPx, sm: "100dvh" },
          flexDirection: { xs: "row", sm: "column" },
          overflowY: { sm: "auto" },
          p: { sm: 0.5, lg: 2 },
          gap: { lg: 2 },
          bgcolor: "surfaceContainer",
          borderColor: "outlineVariant",
          borderStyle: "solid",
          borderWidth: { xs: "1px 0 0", sm: "0 1px 0 0" },
        }}
      >
        <Box component="header" sx={{ display: { xs: "none", lg: "block" } }}>
          <HomeLink />
          {/* Room kept while it loads, so nothing below moves. */}
          <Box sx={{ mt: 1, minHeight: 44 }} data-testid="member-block">
            {profile && (
              <>
                <Typography variant="subtitle2" sx={{ overflowWrap: "anywhere" }}>{`${profile.firstName} ${profile.lastName}`}</Typography>
                <Typography variant="body2" color="textSecondary" sx={{ overflowWrap: "anywhere" }}>
                  {maskEmail(profile.email)}
                </Typography>
              </>
            )}
          </Box>
          <Box sx={{ mt: 1, display: "flex", "& > *": { flex: 1 } }}>
            <NotificationBell count={unread} wide />
          </Box>
        </Box>

        <Box component="nav" aria-label={t.label} sx={{ flex: "1 1 auto", mt: { sm: 1, lg: 0 } }}>
          <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0, display: "flex", height: { xs: "100%", sm: "auto" }, flexDirection: { xs: "row", sm: "column" }, gap: { sm: 0.5 } }}>
            {ITEMS.map(({ label, href, Icon }) => {
              // Disputes belong to Accounts (design.md §7, Phase 6B).
              const also = href === ROUTES.ACCOUNTS && (pathname === ROUTES.DISPUTES || pathname.startsWith(`${ROUTES.DISPUTES}/`));
              const isCurrent = pathname === href || pathname.startsWith(`${href}/`) || also;
              return (
                <Box component="li" key={href} sx={{ flex: { xs: "1 1 0", sm: "none" }, display: "flex" }}>
                  <ButtonBase
                    href={href}
                    aria-current={isCurrent ? "page" : undefined}
                    sx={{
                      width: "100%",
                      minHeight: { xs: 64, lg: 48 },
                      flexDirection: { xs: "column", lg: "row" },
                      justifyContent: { xs: "center", lg: "flex-start" },
                      gap: { xs: 0.5, lg: 1.5 },
                      px: { lg: 2 },
                      borderRadius: { xs: 0, sm: `${shapeTokens.lg}px` },
                      color: isCurrent ? "primary.dark" : "text.secondary",
                      bgcolor: { lg: isCurrent ? "primary.light" : "transparent" },
                      "&:hover": { color: "primary.dark" },
                      ...focusInside,
                    }}
                  >
                    <Box
                      component="span"
                      sx={{ display: "grid", placeItems: "center", width: { xs: 64, sm: 56, lg: 24 }, height: { xs: 32, lg: 24 }, borderRadius: `${shapeTokens.lg}px`, bgcolor: { xs: isCurrent ? "primary.light" : "transparent", lg: "transparent" } }}
                    >
                      <Icon aria-hidden="true" sx={{ fontSize: 24 }} />
                    </Box>
                    {/* Large text grows as far as five labels fit side by side. */}
                    <Typography component="span" sx={{ fontSize: { xs: "clamp(12px, 0.75rem, 3.4vw)", sm: "0.75rem", lg: "0.875rem" }, lineHeight: 1.3333, fontWeight: 600 }}>
                      {label}
                    </Typography>
                  </ButtonBase>
                </Box>
              );
            })}
          </Box>
        </Box>

        <Box sx={{ display: { xs: "none", lg: "flex" }, "& > *": { flex: 1 } }}>
          <SignOutButton />
        </Box>
      </Box>
    </>
  );
}
