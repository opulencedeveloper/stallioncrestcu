"use client";

import LogoutRounded from "@mui/icons-material/LogoutRounded";
import AppBar from "@mui/material/AppBar";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Toolbar from "@mui/material/Toolbar";
import Logo from "@/components/shared/Logo";
import { STAFF_API } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { staffHomeContent as t } from "@/resources/staff";
import { demoBannerHeightVar } from "@/theme/tokens";

// The staff console's top bar. Its menu arrives with the first tools.
export default function StaffAppBar() {
  const { isLoading, sendHttpRequest } = useHttp();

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
      sx={{ top: `var(${demoBannerHeightVar}, 40px)`, bgcolor: "background.paper", borderBottom: 1, borderColor: "outlineVariant" }}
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
          <Button variant="outlined" startIcon={<LogoutRounded />} onClick={signOut} disabled={isLoading} sx={{ ml: "auto", px: { xs: 1.5, sm: 3 } }}>
            {isLoading ? t.signingOut : t.signOut}
          </Button>
        </Toolbar>
      </Container>
    </AppBar>
  );
}
