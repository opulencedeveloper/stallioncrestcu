"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useCallback, useEffect, useState } from "react";
import MfaSetupPanel from "@/components/auth/MfaSetupPanel";
import PasswordField from "@/components/auth/PasswordField";
import RecoveryCodes from "@/components/auth/RecoveryCodes";
import SecuritySection from "@/components/security/SecuritySection";
import { AUTH_RULES, SECURITY_API } from "@/constants/auth";
import { useHttp } from "@/hooks/useHttp";
import { securityContent as t } from "@/resources/security";
import { MfaSetup, MfaStatus, TwoFactorSettingsProps } from "@/types/security";
import { MfaStep } from "@/utils/enum";

// What each form asks for and where it is sent.
const forms = {
  [MfaStep.TurnOn]: { url: SECURITY_API.MFA_SETUP, intro: t.passwordAgain, submit: t.continue, needsCode: false },
  [MfaStep.TurnOff]: { url: SECURITY_API.MFA_DISABLE, intro: t.confirmOff, submit: t.confirmTurnOff, needsCode: true },
  [MfaStep.NewCodes]: { url: SECURITY_API.MFA_RECOVERY_CODES, intro: t.confirmNewCodes, submit: t.confirmCreate, needsCode: true },
};

// Two-factor on the Security page. The key and the recovery codes live only
// in this component's state, and are gone when their step is (SEC-011).
export default function TwoFactorSettings({ onChanged }: TwoFactorSettingsProps) {
  const loader = useHttp();
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const { sendHttpRequest: load } = loader;
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [step, setStep] = useState<MfaStep>(MfaStep.Idle);
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ password?: string; code?: string }>({});

  const refresh = useCallback(
    () => load({ requestConfig: { url: SECURITY_API.MFA, method: "GET" }, successRes: (res) => setStatus(res.data.data as MfaStatus) }),
    [load],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const go = (next: MfaStep, message: string | null = null) => {
    setStep(next);
    setNotice(message);
    setPassword("");
    setCode("");
    setFieldErrors({});
    setError(null);
    if (next !== MfaStep.Setup) setSetup(null);
    if (next !== MfaStep.SaveCodes) setRecoveryCodes(null);
  };

  const showCodes = (codes: string[]) => {
    setSetup(null);
    setRecoveryCodes(codes);
    setStep(MfaStep.SaveCodes);
    refresh();
    onChanged();
  };

  const form = step in forms ? forms[step as keyof typeof forms] : null;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    const typed = code.trim().toUpperCase();
    const found: typeof fieldErrors = {};
    if (!password) found.password = t.passwordError;
    if (form.needsCode && !AUTH_RULES.TOTP_PATTERN.test(typed) && !AUTH_RULES.RECOVERY_CODE_PATTERN.test(typed)) found.code = t.codeError;
    setFieldErrors(found);
    if (Object.keys(found).length) return;

    sendHttpRequest({
      requestConfig: { url: form.url, method: "POST", body: { password, ...(form.needsCode && { code: typed }) } },
      successRes: (res) => {
        if (step === MfaStep.TurnOn) {
          go(MfaStep.Setup);
          setSetup(res.data.data as MfaSetup);
        } else if (step === MfaStep.TurnOff) {
          go(MfaStep.Idle, t.turnedOff);
          refresh();
          onChanged();
        } else {
          go(MfaStep.SaveCodes);
          showCodes((res.data.data as { recoveryCodes: string[] }).recoveryCodes);
        }
      },
    });
  };

  return (
    <SecuritySection id="two-factor" title={t.mfaTitle}>
      {loader.error && (
        <Alert severity="error" role="alert" action={<Button color="inherit" onClick={refresh}>{t.tryAgain}</Button>}>
          {loader.error}
        </Alert>
      )}
      {!status && !loader.error && (
        <Box role="status" aria-label={t.mfaLoading} aria-busy="true">
          <Skeleton variant="text" sx={{ maxWidth: 420 }} />
          <Skeleton variant="rounded" height={48} sx={{ maxWidth: 220, mt: 1 }} />
        </Box>
      )}
      {notice && (
        <Alert severity="success" role="status" data-testid="mfa-notice">
          {notice}
        </Alert>
      )}
      {status && (
        <Stack direction="row" spacing={2} sx={{ alignItems: "flex-start" }}>
          <Chip
            label={status.enabled ? t.mfaOn : t.mfaOff}
            color={status.enabled ? "success" : "default"}
            variant={status.enabled ? "filled" : "outlined"}
            data-testid="mfa-status"
            // No fade: halfway, its white label would be unreadable.
            sx={{ transition: "none" }}
          />
          <Typography sx={{ pt: 0.5 }}>{status.enabled ? t.mfaOnBody(status.recoveryCodesLeft) : t.mfaOffBody}</Typography>
        </Stack>
      )}

      {status && step === MfaStep.Idle && (
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          {status.enabled ? (
            <>
              <Button variant="outlined" onClick={() => go(MfaStep.NewCodes)}>
                {t.newCodes}
              </Button>
              <Button variant="outlined" color="error" onClick={() => go(MfaStep.TurnOff)}>
                {t.turnOff}
              </Button>
            </>
          ) : (
            <Button variant="contained" onClick={() => go(MfaStep.TurnOn)}>
              {t.turnOn}
            </Button>
          )}
        </Stack>
      )}

      {form && (
        <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-label={form.intro}>
          <Stack spacing={2} sx={{ maxWidth: 440 }}>
            <Typography>{form.intro}</Typography>
            {error && (
              <Alert severity="error" role="alert" data-testid="mfa-settings-error">
                {error}
              </Alert>
            )}
            <PasswordField
              id="mfa-settings-password"
              label={t.password}
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              error={Boolean(fieldErrors.password)}
              helperText={fieldErrors.password}
              autoFocus
              required
            />
            {form.needsCode && (
              <TextField
                id="mfa-settings-code"
                label={t.code}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                error={Boolean(fieldErrors.code)}
                helperText={fieldErrors.code}
                autoComplete="one-time-code"
                required
                slotProps={{ htmlInput: { spellCheck: false, maxLength: 20 } }}
              />
            )}
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
              <Button type="submit" variant="contained" color={step === MfaStep.TurnOff ? "error" : "primary"} disabled={isLoading}>
                {form.submit}
              </Button>
              <Button variant="text" onClick={() => go(MfaStep.Idle)}>
                {t.cancel}
              </Button>
            </Stack>
          </Stack>
        </Box>
      )}

      {step === MfaStep.Setup && setup && (
        <MfaSetupPanel setup={setup} confirmUrl={SECURITY_API.MFA_CONFIRM} onConfirmed={showCodes} onCancel={() => go(MfaStep.Idle)} />
      )}
      {step === MfaStep.SaveCodes && recoveryCodes && (
        <RecoveryCodes codes={recoveryCodes} doneLabel={t.savedCodes} onDone={() => go(MfaStep.Idle, t.codesReady)} />
      )}
    </SecuritySection>
  );
}
