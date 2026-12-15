import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ROUTES } from "@/constants/routes";
import { notFoundContent as t } from "@/resources/layout";

export default function NotFoundMessage() {
  return (
    <Box component="main" id="main" tabIndex={-1} data-testid="not-found" sx={{ py: { xs: 6, md: 10 } }}>
      <Container maxWidth="md">
        <Stack spacing={3} sx={{ alignItems: "flex-start" }}>
          <Typography variant="h1">{t.title}</Typography>
          <Typography color="text.secondary">{t.body}</Typography>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ width: { xs: "100%", sm: "auto" } }}>
            <Button href={ROUTES.HOME} variant="contained">
              {t.home}
            </Button>
            <Button href={ROUTES.ABOUT_DEMO} variant="outlined">
              {t.about}
            </Button>
          </Stack>
        </Stack>
      </Container>
    </Box>
  );
}
