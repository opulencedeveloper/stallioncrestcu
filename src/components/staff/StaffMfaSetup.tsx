"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useState } from "react";
import MfaSetupPanel from "@/components/auth/MfaSetupPanel";
import RecoveryCodes from "@/components/auth/RecoveryCodes";
import { STAFF_API } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { staffSetupContent as t, staffSignInContent } from "@/resources/staff";
import { MfaSetup } from "@/types/security";

// Forced on the first staff sign-in. A button makes the key, not opening the
// page: every request replaces the key, so a reload would break a scanned one.
export default function StaffMfaSetup() {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [isOver, setIsOver] = useState(false);

  const start = () =>
    sendHttpRequest({
      requestConfig: { url: STAFF_API.MFA_SETUP, method: "POST" },
      successRes: (res) => setSetup(res.data.data as MfaSetup),
      errorRes: (res) => {
        if (res.status === 401) setIsOver(true);
      },
    });

  if (recoveryCodes) {
    return <RecoveryCodes codes={recoveryCodes} doneLabel={t.finish} onDone={() => window.location.replace(ROUTES.STAFF_HOME)} />;
  }
  return (
    <Box>
      <Stack spacing={1} sx={{ mb: 3, alignItems: "flex-start" }}>
        <Chip label={staffSignInContent.chip} color="primary" size="small" />
        <Typography variant="h1">{t.title}</Typography>
        <Typography color="text.secondary">{t.subtitle}</Typography>
      </Stack>
      <Stack spacing={3}>
        {error && (
          <Alert severity="error" role="alert">
            {error}
          </Alert>
        )}
        {!setup && !isOver && (
          <Button variant="contained" size="large" fullWidth onClick={start} disabled={isLoading}>
            {t.start}
          </Button>
        )}
        {setup && <MfaSetupPanel setup={setup} confirmUrl={STAFF_API.MFA_SETUP_CONFIRM} onConfirmed={setRecoveryCodes} onExpired={() => setIsOver(true)} />}
        {isOver && (
          <Button href={ROUTES.STAFF_SIGN_IN} variant={setup ? "outlined" : "contained"} size="large" fullWidth>
            {t.signInAgain}
          </Button>
        )}
      </Stack>
    </Box>
  );
}
