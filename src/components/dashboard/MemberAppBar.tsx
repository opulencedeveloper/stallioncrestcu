import AppBar from "@mui/material/AppBar";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Container from "@mui/material/Container";
import Toolbar from "@mui/material/Toolbar";
import SignOutButton from "@/components/dashboard/SignOutButton";
import Logo from "@/components/shared/Logo";
import { ROUTES } from "@/constants/routes";
import { demoBannerHeightVar } from "@/theme/tokens";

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
        <Toolbar disableGutters sx={{ minHeight: 64, gap: 2 }}>
          <Link underline="none" href={ROUTES.DASHBOARD}
            aria-label="Stallion Crest home"
            sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, textDecoration: "none", borderRadius: 1,
              "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: 2 } }}
          >
            <Logo size="small" />
          </Link>
          <Box sx={{ ml: "auto" }}>
            <SignOutButton />
          </Box>
        </Toolbar>
      </Container>
    </AppBar>
  );
}
