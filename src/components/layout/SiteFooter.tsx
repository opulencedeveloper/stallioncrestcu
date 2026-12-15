import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Logo from "@/components/shared/Logo";
import { demoNoticeContent, footerContent } from "@/resources/layout";

// On every page (root layout), with the demo notice (safeguard SAFE-002).
export default function SiteFooter() {
  return (
    <Box
      component="footer"
      sx={{ mt: "auto", bgcolor: "surfaceContainer", borderTop: 1, borderColor: "outlineVariant", py: { xs: 4, md: 5 } }}
    >
      <Container maxWidth="lg">
        <Stack spacing={3}>
          <Logo size="small" />
          <Typography variant="body2" data-testid="footer-demo-notice" sx={{ fontWeight: 600, color: "text.primary" }}>
            {demoNoticeContent.footer}
          </Typography>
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
          <Typography variant="body2" color="text.secondary">
            {footerContent.builtWith}
          </Typography>
        </Stack>
      </Container>
    </Box>
  );
}
