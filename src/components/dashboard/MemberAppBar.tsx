import ShieldRounded from "@mui/icons-material/ShieldRounded";
import AppBar from "@mui/material/AppBar";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Toolbar from "@mui/material/Toolbar";
import SignOutButton from "@/components/dashboard/SignOutButton";
import Logo from "@/components/shared/Logo";
import { ROUTES } from "@/constants/routes";
import { dashboardContent as t } from "@/resources/dashboard";
import { demoBannerHeightVar, hideIconOnPhones } from "@/theme/tokens";

// Phase 1A's signed-in top bar. The full MD3 navigation (bottom bar, rail,
// sidebar and the FAB) arrives with the accounts in Phase 2.
export default function MemberAppBar() {
  return (
    <AppBar
      position="sticky"
      color="inherit"
      elevation={0}
      sx={{ top: `var(${demoBannerHeightVar}, 40px)`, bgcolor: "background.paper", borderBottom: 1, borderColor: "outlineVariant" }}
    >
      <Container maxWidth="lg">
        <Toolbar disableGutters sx={{ minHeight: 64, gap: { xs: 1, sm: 2 } }}>
          <Link underline="none" href={ROUTES.DASHBOARD}
            aria-label="Stallion Crest home"
            sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, textDecoration: "none", borderRadius: 1,
              "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: 2 } }}
          >
            <Logo size="small" />
          </Link>
          <Stack direction="row" spacing={{ xs: 0.5, sm: 1 }} sx={{ ml: "auto" }}>
            <Button href={ROUTES.SECURITY} variant="text" startIcon={<ShieldRounded />} sx={{ px: { xs: 1, sm: 2 }, ...hideIconOnPhones }}>
              {t.security}
            </Button>
            <SignOutButton />
          </Stack>
        </Toolbar>
      </Container>
    </AppBar>
  );
}
