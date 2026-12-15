import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ROUTES } from "@/constants/routes";
import { errorContent as t } from "@/resources/layout";

export default function ErrorMessage({ onRetry }: { onRetry: () => void }) {
  return (
    <Box component="main" id="main" tabIndex={-1} data-testid="page-error" sx={{ py: { xs: 6, md: 10 } }}>
      <Container maxWidth="md">
        <Stack spacing={3} sx={{ alignItems: "flex-start" }}>
          <Typography variant="h1">{t.title}</Typography>
          <Typography color="text.secondary">{t.body}</Typography>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ width: { xs: "100%", sm: "auto" } }}>
            <Button variant="contained" onClick={onRetry}>
              {t.retry}
            </Button>
            <Button href={ROUTES.HOME} variant="outlined">
              {t.home}
            </Button>
          </Stack>
        </Stack>
      </Container>
    </Box>
  );
}
