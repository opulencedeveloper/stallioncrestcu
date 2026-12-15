"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import CodeInput from "@/components/auth/CodeInput";
import { AUTH_QUERY_KEYS, AUTH_REALMS, AUTH_RULES, EMPTY_CODE } from "@/constants/auth";
import { useHttp } from "@/hooks/useHttp";
import { mfaContent as t } from "@/resources/auth";
import { RealmProps } from "@/types/security";
import { AuthRealm } from "@/utils/enum";

// The step between the right password and the session, for members (/mfa)
// and staff (/staff/mfa).
export default function MfaForm({ realm }: RealmProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isLoading, error, sendHttpRequest } = useHttp();
  const { MFA_URL, HOME_PATH, SIGN_IN_PATH } = AUTH_REALMS[realm];
  const [isRecovery, setIsRecovery] = useState(false);
  const [digits, setDigits] = useState<string[]>(EMPTY_CODE);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  // The five minutes are over: only a new sign-in helps.
  const [isOver, setIsOver] = useState(false);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const code = isRecovery ? recoveryCode.trim() : digits.join("");
    const isComplete = isRecovery ? AUTH_RULES.RECOVERY_CODE_PATTERN.test(code) : code.length === AUTH_RULES.CODE_LENGTH;
    setFieldError(isComplete ? null : isRecovery ? t.recoveryCodeError : t.codeError);
    if (!isComplete) return;

    const redirectTo = realm === AuthRealm.Member ? searchParams.get(AUTH_QUERY_KEYS.REDIRECT_TO) : null;
    sendHttpRequest({
      requestConfig: { url: MFA_URL, method: "POST", body: { code, ...(redirectTo && { redirectTo }) } },
      successRes: (res) => {
        const data = res.data.data as { redirectTo?: string } | null;
        router.replace(data?.redirectTo ?? HOME_PATH);
      },
      errorRes: (res) => {
        if (res.status === 401) setIsOver(true);
        setDigits(EMPTY_CODE);
        if (!isRecovery) document.getElementById("mfa-code-1")?.focus();
      },
    });
  };

  const onSwitch = () => {
    setIsRecovery((value) => !value);
    setFieldError(null);
    setDigits(EMPTY_CODE);
    setRecoveryCode("");
  };

  return (
    <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="mfa-title">
      <Stack spacing={1} sx={{ mb: 3 }}>
        <Typography id="mfa-title" variant="h1">
          {isRecovery ? t.recoveryTitle : t.title}
        </Typography>
        <Typography color="text.secondary">{isRecovery ? t.recoverySubtitle : t.subtitle}</Typography>
      </Stack>

      {error && (
        <Alert severity="error" role="alert" data-testid="mfa-error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {isOver ? (
        <Button href={SIGN_IN_PATH} variant="contained" size="large" fullWidth>
          {t.signInAgain}
        </Button>
      ) : (
        <Stack spacing={3}>
          {isRecovery ? (
            <TextField
              id="mfa-recovery-code"
              label={t.recoveryCode}
              value={recoveryCode}
              onChange={(event) => setRecoveryCode(event.target.value.toUpperCase())}
              error={Boolean(fieldError)}
              helperText={fieldError ?? t.recoveryCodeHelp}
              autoComplete="off"
              autoFocus
              required
              slotProps={{ htmlInput: { autoCapitalize: "characters", spellCheck: false, maxLength: 20 } }}
            />
          ) : (
            <CodeInput id="mfa-code" label={t.code} digits={digits} onChange={setDigits} error={fieldError} autoFocus />
          )}
          <Button type="submit" variant="contained" size="large" fullWidth disabled={isLoading}>
            {t.submit}
          </Button>
          <Button variant="text" fullWidth onClick={onSwitch}>
            {isRecovery ? t.useApp : t.useRecovery}
          </Button>
        </Stack>
      )}
    </Box>
  );
}
