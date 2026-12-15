"use client";

import CloseRounded from "@mui/icons-material/CloseRounded";
import MenuRounded from "@mui/icons-material/MenuRounded";
import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemText from "@mui/material/ListItemText";
import Stack from "@mui/material/Stack";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import Logo from "@/components/shared/Logo";
import { ROUTES } from "@/constants/routes";
import { headerContent } from "@/resources/layout";
import { demoBannerHeightVar } from "@/theme/tokens";

// Sticky public top bar, below the demo banner (design.md §1, §7). Under
// `md` the links move into a drawer.
export default function PublicHeader() {
  const [open, setOpen] = useState(false);

  return (
    <AppBar
      position="sticky"
      color="inherit"
      elevation={0}
      sx={{ top: `var(${demoBannerHeightVar}, 40px)`, bgcolor: "background.paper", borderBottom: 1, borderColor: "outlineVariant" }}
    >
      <Container maxWidth="lg">
        <Toolbar disableGutters sx={{ minHeight: 64, gap: 2 }}>
          <Link underline="none" href={ROUTES.HOME}
            aria-label={headerContent.homeLabel}
            sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, textDecoration: "none", borderRadius: 1,
              "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: 2 } }}
          >
            <Logo />
          </Link>
          <Box component="nav" aria-label="Main" sx={{ display: { xs: "none", md: "flex" }, gap: 0.5, mx: "auto" }}>
            {headerContent.nav.map((item) => (
              <Button key={item.href} href={item.href} color="inherit" sx={{ fontWeight: 500 }}>
                {item.label}
              </Button>
            ))}
          </Box>
          <Stack direction="row" spacing={1} sx={{ ml: { xs: "auto", md: 0 }, display: { xs: "none", sm: "flex" } }}>
            <Button href={ROUTES.SIGN_IN} variant="outlined" color="primary">
              {headerContent.signIn}
            </Button>
            <Button href={ROUTES.SIGN_UP} variant="contained" color="tertiary">
              {headerContent.openAccount}
            </Button>
          </Stack>
          <IconButton
            aria-label={headerContent.openMenu}
            aria-expanded={open}
            aria-controls="public-menu"
            onClick={() => setOpen(true)}
            sx={{ display: { md: "none" }, ml: { xs: "auto", sm: 0 } }}
          >
            <MenuRounded />
          </IconButton>
        </Toolbar>
      </Container>
      <Drawer
        id="public-menu"
        anchor="right"
        open={open}
        onClose={() => setOpen(false)}
        slotProps={{ paper: { sx: { width: 300, pt: `var(${demoBannerHeightVar}, 40px)` } } }}
      >
        <Stack direction="row" sx={{ alignItems: "center", justifyContent: "space-between", px: 2, py: 1 }}>
          <Typography variant="h5" component="h2">
            {headerContent.menuTitle}
          </Typography>
          <IconButton aria-label={headerContent.closeMenu} onClick={() => setOpen(false)}>
            <CloseRounded />
          </IconButton>
        </Stack>
        <List component="nav" aria-label="Menu">
          {headerContent.nav.map((item) => (
            <ListItemButton key={item.href} href={item.href} onClick={() => setOpen(false)}>
              <ListItemText primary={item.label} />
            </ListItemButton>
          ))}
        </List>
        <Stack spacing={1.5} sx={{ p: 2 }}>
          <Button href={ROUTES.SIGN_IN} variant="outlined" onClick={() => setOpen(false)}>
            {headerContent.signIn}
          </Button>
          <Button href={ROUTES.SIGN_UP} variant="contained" color="tertiary" onClick={() => setOpen(false)}>
            {headerContent.openAccount}
          </Button>
        </Stack>
      </Drawer>
    </AppBar>
  );
}
