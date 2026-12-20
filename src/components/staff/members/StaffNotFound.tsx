import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { ROUTES } from "@/constants/routes";
import { staffMemberContent as t } from "@/resources/staff-members";

// An unknown member or account, or one that isn't this member's: one
// answer for both, as the API gives (D68).
export default function StaffNotFound() {
  return (
    <Box component="main" id="main" tabIndex={-1} data-testid="not-found" sx={{ py: { xs: 6, md: 10 } }}>
      <Container maxWidth="md">
        <Stack spacing={3} sx={{ alignItems: "flex-start" }}>
          <Typography variant="h1">{t.notFound}</Typography>
          <Typography color="textSecondary">{t.notFoundBody}</Typography>
          <Button href={ROUTES.STAFF_MEMBERS} variant="contained">
            {t.back}
          </Button>
        </Stack>
      </Container>
    </Box>
  );
}
