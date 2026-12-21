"use client";

import CloseRounded from "@mui/icons-material/CloseRounded";
import MenuRounded from "@mui/icons-material/MenuRounded";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { usePathname } from "next/navigation";
import { useState } from "react";
import PillButton from "@/components/public/PillButton";
import { contentWidth, focusRing } from "@/components/public/styles";
import Logo from "@/components/shared/Logo";
import { ROUTES } from "@/constants/routes";
import { publicHeaderContent as t, publicNav } from "@/resources/public-site";
import {
  colorTokens as c,
  darkBandTokens as d,
  publicHeaderWidePx,
  siteNoticeHeightPx,
} from "@/theme/tokens";

// From here on the wordmark, the four links and both pills fit one row at
// normal text size; below it the links are in the drawer.
const wide = `@media (min-width: ${publicHeaderWidePx}px)`;

const navLinkSx = {
  color: d.onDark,
  fontWeight: 500,
  fontSize: "1rem",
  minHeight: 48,
  px: 1.5,
  borderRadius: 9999,
  position: "relative",
  transition: "background-color 150ms",
  "&:hover": { bgcolor: "rgba(255,255,255,0.12)" },
  "@media (prefers-reduced-motion: reduce)": { transition: "none" },
  // The current page: a gold line under its name, and aria-current.
  "&[aria-current=page]::after": {
    content: '""',
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 8,
    height: 2,
    borderRadius: 1,
    bgcolor: c.tertiary,
  },
  ...focusRing("dark"),
} as const;

// The public top bar (design.md §13.6): dark, 64 px, sticky. From 1000 px the
// four page links sit in the bar; below it they move into a drawer from the
// menu button, with "Sign in" and "Open an account". The drawer keeps focus
// inside, closes on Escape and gives focus back to the button (MUI's modal),
// and leaves room at the bottom for the footer line.
export default function PublicHeader() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname() ?? "/";
  const current = (href: string) => (pathname === href ? "page" : undefined);

  return (
    <AppBar
      position="sticky"
      elevation={0}
      sx={{
        top: 0,
        bgcolor: d.canvasDark,
        color: d.onDark,
        borderBottom: `1px solid ${d.hairlineDark}`,
        backgroundImage: "none",
      }}
    >
      <Toolbar
        disableGutters
        // With enlarged text the bar takes a second row, never more width.
        sx={{
          minHeight: 64,
          columnGap: 2,
          flexWrap: "wrap",
          width: "100%",
          ...contentWidth,
        }}
      >
        <Link
          underline="none"
          href={ROUTES.HOME}
          aria-label={t.homeLabel}
          aria-current={current(ROUTES.HOME)}
          sx={{
            display: "inline-flex",
            alignItems: "center",
            minHeight: 48,
            borderRadius: 1,
            ...focusRing("dark"),
          }}
        >
          <Logo inverse />
        </Link>
        <Box
          component="nav"
          aria-label={t.navLabel}
          sx={{
            display: "none",
            [wide]: { display: "flex" },
            flexWrap: "wrap",
            gap: 0.5,
            mx: "auto",
          }}
        >
          {publicNav.map((item) => (
            <Button
              key={item.href}
              href={item.href}
              aria-current={current(item.href)}
              disableRipple
              sx={navLinkSx}
            >
              {item.label}
            </Button>
          ))}
        </Box>
        <Stack
          direction="row"
          spacing={1}
          sx={{
            ml: "auto",
            display: { xs: "none", sm: "flex" },
            [wide]: { ml: 0 },
          }}
        >
          <PillButton href={ROUTES.SIGN_IN} tone="onDarkOutlined">
            {t.signIn}
          </PillButton>
          <PillButton href={ROUTES.SIGN_UP} tone="onDark">
            {t.openAccount}
          </PillButton>
        </Stack>
        <IconButton
          aria-label={t.openMenu}
          aria-expanded={open}
          aria-controls="public-menu"
          onClick={() => setOpen(true)}
          sx={{
            ml: { xs: "auto", sm: 0 },
            [wide]: { display: "none" },
            color: d.onDark,
            ...focusRing("dark"),
          }}
        >
          <MenuRounded />
        </IconButton>
      </Toolbar>
      <Drawer
        id="public-menu"
        anchor="right"
        open={open}
        onClose={() => setOpen(false)}
        slotProps={{
          paper: {
            sx: {
              width: "min(320px, 85vw)",
              bgcolor: d.canvasDark,
              color: d.onDark,
              backgroundImage: "none",
              pb: `${siteNoticeHeightPx + 8}px`,
            },
          },
        }}
      >
        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            justifyContent: "space-between",
            pl: 2.5,
            pr: 1,
            py: 1,
          }}
        >
          <Typography variant="h5" component="h2" sx={{ color: "inherit" }}>
            {t.menuTitle}
          </Typography>
          <IconButton
            aria-label={t.closeMenu}
            onClick={() => setOpen(false)}
            sx={{ color: d.onDark, ...focusRing("dark") }}
          >
            <CloseRounded />
          </IconButton>
        </Stack>
        <Stack component="nav" aria-label={t.menuLabel} sx={{ px: 1.5 }}>
          {publicNav.map((item) => (
            <Button
              key={item.href}
              href={item.href}
              aria-current={current(item.href)}
              onClick={() => setOpen(false)}
              disableRipple
              sx={{
                ...navLinkSx,
                justifyContent: "flex-start",
                fontSize: "1.125rem",
                "&[aria-current=page]::after": {
                  ...navLinkSx["&[aria-current=page]::after"],
                  right: "auto",
                  width: 32,
                },
              }}
            >
              {item.label}
            </Button>
          ))}
        </Stack>
        <Stack spacing={1.5} sx={{ p: 2.5 }}>
          <PillButton
            href={ROUTES.SIGN_IN}
            tone="onDarkOutlined"
            onClick={() => setOpen(false)}
          >
            {t.signIn}
          </PillButton>
          <PillButton
            href={ROUTES.SIGN_UP}
            tone="onDark"
            onClick={() => setOpen(false)}
          >
            {t.openAccount}
          </PillButton>
        </Stack>
      </Drawer>
    </AppBar>
  );
}
