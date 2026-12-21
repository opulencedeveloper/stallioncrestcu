"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import ActiveSessions from "@/components/security/ActiveSessions";
import SecurityAlerts from "@/components/security/SecurityAlerts";
import SecuritySection from "@/components/security/SecuritySection";
import TwoFactorSettings from "@/components/security/TwoFactorSettings";
import { ROUTES } from "@/constants/routes";
import { memberDetailsContent } from "@/resources/membership";
import { securityContent as t } from "@/resources/security";

export default function SecurityPage() {
  // Two-factor changes cause an alert: the list loads again to show it.
  const [changes, setChanges] = useState(0);
  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="md">
        <Stack spacing={3}>
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="textSecondary">{t.intro}</Typography>
          </Stack>
          <SecuritySection id="details" title={t.detailsTitle} intro={memberDetailsContent.securityIntro}>
            <Button href={ROUTES.YOUR_DETAILS} variant="outlined" sx={{ alignSelf: "flex-start" }}>
              {memberDetailsContent.view}
            </Button>
          </SecuritySection>
          <SecuritySection id="password" title={t.passwordTitle} intro={t.passwordBody}>
            <Button href={ROUTES.FORGOT_PASSWORD} variant="outlined" sx={{ alignSelf: "flex-start" }}>
              {t.passwordReset}
            </Button>
          </SecuritySection>
          <TwoFactorSettings onChanged={() => setChanges((count) => count + 1)} />
          <ActiveSessions />
          <SecurityAlerts changes={changes} />
        </Stack>
      </Container>
    </Box>
  );
}
