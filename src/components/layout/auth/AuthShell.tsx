import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import PublicScope from "@/components/public/PublicScope";
import { display } from "@/components/public/styles";
import Logo from "@/components/shared/Logo";
import { ROUTES } from "@/constants/routes";
import { authBrandContent } from "@/resources/auth";
import { colorTokens as c, darkBandTokens as d } from "@/theme/tokens";
import { ChildrenProps } from "@/types/shared";
import { BRAND } from "@/constants/brand";

const darkLinkFocus = {
  "&:focus-visible": { outline: `3px solid ${d.onDark}`, outlineOffset: 2 },
};

const homeLinkSx = {
  display: "inline-flex",
  alignItems: "center",
  minHeight: 48,
  textDecoration: "none",
  borderRadius: 1,
  "&:focus-visible": {
    outline: "3px solid",
    outlineColor: "secondary.main",
    outlineOffset: 2,
  },
} as const;

// Split-screen auth layout (design.md §8, restyled in Phase 7A): a black
// brand panel ≥ 1200 px, a compact dark strip 600–1199 px, form only with
// the logo on phones. The form panel is white; PublicScope "auth" puts the
// labels above the fields and makes the buttons pills. Nothing here moves.
export default function AuthShell({ children }: ChildrenProps) {
  return (
    <PublicScope variant="auth">
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "5fr 7fr" },
          flex: 1,
          bgcolor: c.surface,
        }}
      >
        <Box
          component="aside"
          aria-label={BRAND.NAME}
          sx={{
            display: { xs: "none", lg: "flex" },
            flexDirection: "column",
            justifyContent: "space-between",
            p: 6,
            color: d.onDark,
            bgcolor: d.canvasDark,
          }}
        >
          <Link
            underline="none"
            href={ROUTES.HOME}
            aria-label={`${BRAND.NAME} home`}
            sx={{ ...homeLinkSx, ...darkLinkFocus }}
          >
            <Logo inverse />
          </Link>
          <Stack spacing={3} sx={{ maxWidth: 420 }}>
            <Typography
              component="p"
              sx={{
                ...display.section,
                fontSize: "clamp(32px, 2vw + 1rem, 44px)",
                color: "inherit",
              }}
            >
              {authBrandContent.promise}
            </Typography>
            <Stack
              component="ul"
              spacing={1.5}
              sx={{ listStyle: "none", p: 0, m: 0 }}
            >
              {authBrandContent.points.map((point) => (
                <Stack
                  component="li"
                  key={point}
                  direction="row"
                  spacing={1.5}
                  sx={{ alignItems: "center" }}
                >
                  <CheckCircleRounded
                    aria-hidden="true"
                    sx={{ color: c.tertiary }}
                  />
                  <Typography sx={{ color: "inherit", fontSize: "1.125rem" }}>
                    {point}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </Stack>
          <Typography variant="body2" sx={{ color: d.onDarkMuted }}>
            {authBrandContent.note}
          </Typography>
        </Box>

        <Box sx={{ display: "flex", flexDirection: "column" }}>
          <Box
            sx={{
              display: { xs: "none", sm: "flex", lg: "none" },
              alignItems: "center",
              gap: 2,
              minHeight: 120,
              px: 4,
              color: d.onDark,
              bgcolor: d.canvasDark,
            }}
          >
            <Link
              underline="none"
              href={ROUTES.HOME}
              aria-label={`${BRAND.NAME} home`}
              sx={{ ...homeLinkSx, ...darkLinkFocus }}
            >
              <Logo inverse />
            </Link>
            <Typography sx={{ color: d.onDarkMuted }}>
              {authBrandContent.promise}
            </Typography>
          </Box>
          <Box
            component="main"
            id="main"
            tabIndex={-1}
            sx={{
              flex: 1,
              display: "flex",
              justifyContent: "center",
              alignItems: { xs: "flex-start", lg: "center" },
              px: { xs: 2, sm: 4 },
              py: { xs: 3, sm: 5 },
            }}
          >
            <Box
              sx={{
                width: "100%",
                maxWidth: { xs: "100%", sm: 480, lg: 440 },
                border: { xs: 0, sm: 1, lg: 0 },
                borderColor: { sm: "outlineVariant" },
                borderRadius: "20px",
                p: { xs: 0, sm: 4, lg: 0 },
              }}
            >
              <Box sx={{ display: { xs: "block", sm: "none" }, mb: 3 }}>
                <Link
                  underline="none"
                  href={ROUTES.HOME}
                  aria-label={`${BRAND.NAME} home`}
                  sx={homeLinkSx}
                >
                  <Logo />
                </Link>
              </Box>
              {children}
            </Box>
          </Box>
        </Box>
      </Box>
    </PublicScope>
  );
}
