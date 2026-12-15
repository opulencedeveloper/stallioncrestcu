"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useState } from "react";
import PasswordField from "@/components/auth/PasswordField";
import { AUTH_API, AUTH_RULES, RESET_DONE_KEY, RESET_EMAIL_KEY } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { useStoredValue } from "@/hooks/useStoredValue";
import { resetPasswordContent as t } from "@/resources/auth";
import { fieldErrorsFrom } from "@/utils/form";

export default function ResetPasswordForm() {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const knownEmail = useStoredValue(RESET_EMAIL_KEY);
  const [typedEmail, setTypedEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const email = (knownEmail ?? typedEmail).trim().toLowerCase();

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const found: Record<string, string> = {};
    if (!AUTH_RULES.EMAIL_PATTERN.test(email)) found.email = "Enter a valid email address";
    if (code.length !== AUTH_RULES.CODE_LENGTH) found.code = `The code is ${AUTH_RULES.CODE_LENGTH} digits`;
    if (password.length < AUTH_RULES.PASSWORD_MIN_LENGTH) found.password = `Password must be at least ${AUTH_RULES.PASSWORD_MIN_LENGTH} characters`;
    setErrors(found);
    if (Object.keys(found).length) return;

    sendHttpRequest({
      requestConfig: { url: AUTH_API.RESET_PASSWORD, method: "POST", body: { email, code, password } },
      successRes: () => {
        sessionStorage.removeItem(RESET_EMAIL_KEY);
        sessionStorage.setItem(RESET_DONE_KEY, "1");
        // A full page load: this browser may just have been signed out, so
        // nothing kept in memory for the member is reused.
        window.location.replace(ROUTES.SIGN_IN);
      },
      errorRes: (res) => setErrors(fieldErrorsFrom(res)),
    });
  };

  return (
    <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="reset-title">
      <Stack spacing={1} sx={{ mb: 3 }}>
        <Typography id="reset-title" variant="h1">
          {t.title}
        </Typography>
        <Typography color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
          {knownEmail ? t.subtitle(knownEmail) : t.subtitleNoEmail}
        </Typography>
      </Stack>

      {error && (
        <Alert severity="error" role="alert" data-testid="reset-error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      <Stack spacing={3}>
        <Button href={ROUTES.DEMO_INBOX} variant="outlined" fullWidth>
          {t.openInbox}
        </Button>
        {!knownEmail && (
          <TextField
            id="reset-email"
            label={t.email}
            type="email"
            autoComplete="email"
            value={typedEmail}
            onChange={(event) => setTypedEmail(event.target.value)}
            error={Boolean(errors.email)}
            helperText={errors.email}
            required
          />
        )}
        <TextField
          id="reset-code"
          label={t.code}
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, AUTH_RULES.CODE_LENGTH))}
          error={Boolean(errors.code)}
          helperText={errors.code ?? t.codeHelp}
          autoComplete="one-time-code"
          required
          slotProps={{ htmlInput: { inputMode: "numeric", pattern: "[0-9]*", maxLength: AUTH_RULES.CODE_LENGTH } }}
        />
        <PasswordField
          id="reset-password"
          label={t.password}
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={Boolean(errors.password)}
          helperText={errors.password ?? t.passwordHelp}
          required
        />
        <Typography variant="body2" color="text.secondary">
          {t.note}
        </Typography>
        <Button type="submit" variant="contained" size="large" fullWidth disabled={isLoading}>
          {t.submit}
        </Button>
        <Stack direction="row" useFlexGap sx={{ justifyContent: "center", flexWrap: "wrap", columnGap: 3 }}>
          <Link href={ROUTES.FORGOT_PASSWORD} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, px: 0.5 }}>
            {t.newCode}
          </Link>
          <Link href={ROUTES.SIGN_IN} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, px: 0.5 }}>
            {t.backToSignIn}
          </Link>
        </Stack>
      </Stack>
    </Box>
  );
}
