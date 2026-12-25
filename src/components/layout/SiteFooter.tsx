import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { contentWidth, focusRing } from "@/components/public/styles";
import Logo from "@/components/shared/Logo";
import { publicFooterContent as t } from "@/resources/public-site";
import { darkBandTokens as d } from "@/theme/tokens";

// The footer of the pages of signed-out visitors (design.md §9, §13.6): the
// public pages and the member and staff sign-in pages render it in their
// layouts. Dark, the wordmark, two link columns and one plain line; no
// social, legal or regulator links. Signed-in, not-found and error pages
// show only the safeguard line, SiteNotice, which the root layout renders
// after every page, below this footer (owner, Phase 5A review).
export default function SiteFooter() {
  return (
    <Box
      component="footer"
      data-screen-only=""
      sx={{
        mt: "auto",
        bgcolor: d.canvasDark,
        color: d.onDark,
        py: { xs: 6, md: 8 },
      }}
    >
      <Box
        sx={{
          ...contentWidth,
          display: "grid",
          gap: { xs: 4, md: 6 },
          gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "1fr 1fr" },
        }}
      >
        <Box>
          <Logo inverse />
          <Typography sx={{ mt: 2, color: d.onDarkMuted, maxWidth: 360 }}>
            {t.line}
          </Typography>
          <Typography sx={{ mt: 1, color: d.onDarkMuted }}>
            {t.contactLabel}:{" "}
            <Link
              href={`mailto:${t.email}`}
              underline="hover"
              sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, color: d.onDark, fontWeight: 500, overflowWrap: "anywhere", ...focusRing("dark") }}
            >
              {t.email}
            </Link>
          </Typography>
        </Box>
        <Box
          component="nav"
          aria-label={t.label}
          sx={{
            display: "grid",
            gap: 4,
            gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "1fr 1fr" },
          }}
        >
          {t.columns.map((column) => (
            <Box key={column.title}>
              <Typography
                component="h2"
                sx={{
                  fontWeight: 600,
                  fontSize: "1rem",
                  mb: 1,
                  color: d.onDark,
                }}
              >
                {column.title}
              </Typography>
              <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      underline="hover"
                      sx={{
                        display: "inline-flex",
                        alignItems: "center",
                        minHeight: 48,
                        minWidth: 48,
                        color: d.onDarkMuted,
                        fontWeight: 500,
                        "&:hover": { color: d.onDark },
                        ...focusRing("dark"),
                      }}
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </Box>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}
