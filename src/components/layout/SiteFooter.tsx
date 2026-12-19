import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Logo from "@/components/shared/Logo";
import { footerContent } from "@/resources/layout";

// Links at the end of the pages of signed-out visitors: the landing pages
// and the member and staff sign-in pages render it in their layouts.
// Signed-in, not-found and error pages show only the safeguard line,
// SiteNotice, which the root layout renders after every page (owner, Phase
// 5A review).
export default function SiteFooter() {
  return (
    <Box
      component="footer"
      data-screen-only=""
      sx={{ mt: "auto", bgcolor: "surfaceContainer", borderTop: 1, borderColor: "outlineVariant", py: { xs: 4, md: 5 } }}
    >
      <Container maxWidth="lg">
        <Stack spacing={3}>
          <Logo size="small" />
          <Box component="nav" aria-label={footerContent.linksLabel}>
            <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", columnGap: 1 }}>
              {footerContent.links.map((link) => (
                <Link
                  key={link.href}
                 
                  href={link.href}
                  sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, px: 1 }}
                >
                  {link.label}
                </Link>
              ))}
            </Stack>
          </Box>
          <Typography variant="body2" color="textSecondary">
            {footerContent.builtWith}
          </Typography>
        </Stack>
      </Container>
    </Box>
  );
}
