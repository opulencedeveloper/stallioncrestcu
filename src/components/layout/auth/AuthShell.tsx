import CheckCircleRounded from "@mui/icons-material/CheckCircleRounded";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Logo from "@/components/shared/Logo";
import { ROUTES } from "@/constants/routes";
import { authBrandContent } from "@/resources/auth";
import { ChildrenProps } from "@/types/shared";

const gradient = "linear-gradient(135deg, #1B3A6B 0%, #3A55C4 100%)";

const homeLinkSx = {
  display: "inline-flex",
  alignItems: "center",
  minHeight: 48,
  textDecoration: "none",
  borderRadius: 1,
  "&:focus-visible": { outline: "3px solid", outlineColor: "secondary.main", outlineOffset: 2 },
} as const;

// Split-screen auth layout, "Clean Fintech Minimalism" (design.md §8):
// brand panel ≥ 1200 px, compact brand strip 600–1199 px, form only with
// the logo on phones.
export default function AuthShell({ children }: ChildrenProps) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", lg: "5fr 7fr" }, flex: 1 }}>
      <Box
        component="aside"
        aria-label="Stallion Crest"
        sx={{ display: { xs: "none", lg: "flex" }, flexDirection: "column", justifyContent: "space-between", p: 6, color: "#FFFFFF", background: gradient }}
      >
        <Link underline="none" href={ROUTES.HOME} aria-label="Stallion Crest home" sx={{ ...homeLinkSx, "&:focus-visible": { outline: "3px solid #FFFFFF", outlineOffset: 2 } }}>
          <Logo inverse />
        </Link>
        <Stack spacing={3} sx={{ maxWidth: 420 }}>
          <Typography component="p" variant="h2" sx={{ color: "inherit" }}>
            {authBrandContent.promise}
          </Typography>
          <Stack component="ul" spacing={1.5} sx={{ listStyle: "none", p: 0, m: 0 }}>
            {authBrandContent.points.map((point) => (
              <Stack component="li" key={point} direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
                <CheckCircleRounded aria-hidden="true" sx={{ color: "#FFF0C7" }} />
                <Typography sx={{ color: "inherit" }}>{point}</Typography>
              </Stack>
            ))}
          </Stack>
        </Stack>
        <Typography variant="body2" sx={{ color: "#E8EDF8" }}>
          Demo project. Not a real bank. No real money.
        </Typography>
      </Box>

      <Box sx={{ display: "flex", flexDirection: "column" }}>
        <Box
          sx={{ display: { xs: "none", sm: "flex", lg: "none" }, alignItems: "center", gap: 2, minHeight: 120, px: 4, color: "#FFFFFF", background: gradient }}
        >
          <Link underline="none" href={ROUTES.HOME} aria-label="Stallion Crest home" sx={{ ...homeLinkSx, "&:focus-visible": { outline: "3px solid #FFFFFF", outlineOffset: 2 } }}>
            <Logo inverse />
          </Link>
          <Typography sx={{ color: "inherit" }}>{authBrandContent.promise}</Typography>
        </Box>
        <Box
          component="main"
          id="main"
          tabIndex={-1}
          sx={{ flex: 1, display: "flex", justifyContent: "center", alignItems: { xs: "flex-start", lg: "center" }, px: { xs: 2, sm: 4 }, py: { xs: 3, sm: 5 } }}
        >
          <Box
            sx={{
              width: "100%",
              maxWidth: { xs: "100%", sm: 480, lg: 440 },
              border: { xs: 0, sm: 1, lg: 0 },
              borderColor: { sm: "outlineVariant" },
              borderRadius: 3,
              p: { xs: 0, sm: 4, lg: 0 },
            }}
          >
            <Box sx={{ display: { xs: "block", sm: "none" }, mb: 3 }}>
              <Link underline="none" href={ROUTES.HOME} aria-label="Stallion Crest home" sx={homeLinkSx}>
                <Logo />
              </Link>
            </Box>
            {children}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
