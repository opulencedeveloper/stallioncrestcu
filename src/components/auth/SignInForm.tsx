"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import PasswordField from "@/components/auth/PasswordField";
import FocusedError from "@/components/shared/FocusedError";
import { AUTH_API, AUTH_QUERY_KEYS, AUTH_RULES, RESET_DONE_KEY } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useFocusFirstError } from "@/hooks/useFocusFirstError";
import { useHttp } from "@/hooks/useHttp";
import { useStoredValue } from "@/hooks/useStoredValue";
import { signInContent as t } from "@/resources/auth";
import { rememberPendingEmail } from "@/utils/email";
import { MessageResponse } from "@/utils/enum";

export default function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isLoading, error, sendHttpRequest } = useHttp();
  const resetDone = useStoredValue(RESET_DONE_KEY);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const form = useFocusFirstError(fieldErrors);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const found: typeof fieldErrors = {};
    if (!AUTH_RULES.EMAIL_PATTERN.test(email.trim())) found.email = "Enter a valid email address";
    if (!password) found.password = "Password is required";
    setFieldErrors(found);
    if (Object.keys(found).length) return;

    const redirectTo = searchParams.get(AUTH_QUERY_KEYS.REDIRECT_TO);
    sendHttpRequest({
      requestConfig: {
        url: AUTH_API.SIGN_IN,
        method: "POST",
        body: { email: email.trim().toLowerCase(), password, ...(redirectTo && { redirectTo }) },
      },
      successRes: (res) => {
        if (res.data.message === MessageResponse.VerifyEmail) {
          rememberPendingEmail(email.trim().toLowerCase(), res.data.data as { isEmailSent?: boolean });
          router.push(ROUTES.VERIFY_EMAIL);
          return;
        }
        sessionStorage.removeItem(RESET_DONE_KEY);
        const data = res.data.data as { redirectTo?: string };
        if (res.data.message === MessageResponse.MfaRequired) {
          // Already checked by the server, which checks it again after the code.
          const next = new URLSearchParams({ [AUTH_QUERY_KEYS.REDIRECT_TO]: data.redirectTo ?? ROUTES.DASHBOARD });
          router.push(`${ROUTES.MFA}?${next}`);
          return;
        }
        router.replace(data.redirectTo ?? ROUTES.DASHBOARD);
      },
    });
  };

  return (
    <Box ref={form} component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="sign-in-title">
      <Stack spacing={1} sx={{ mb: 3 }}>
        <Typography id="sign-in-title" variant="h1">
          {t.title}
        </Typography>
        <Typography color="textSecondary">{t.subtitle}</Typography>
      </Stack>

      {resetDone && !error && (
        <Alert severity="success" role="status" data-testid="reset-done" sx={{ mb: 3 }}>
          {t.resetDone}
        </Alert>
      )}
      {error && (
        <FocusedError testId="sign-in-error">{error}</FocusedError>
      )}

      <Stack spacing={3}>
        <TextField
          id="sign-in-email"
          label={t.email}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={Boolean(fieldErrors.email)}
          helperText={fieldErrors.email}
          required
        />
        <Box>
          <PasswordField
            id="sign-in-password"
            label={t.password}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={Boolean(fieldErrors.password)}
            helperText={fieldErrors.password}
            required
            fullWidth
          />
          <Link href={ROUTES.FORGOT_PASSWORD} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, px: 0.5 }}>
            {t.forgot}
          </Link>
        </Box>
        <Button type="submit" variant="contained" size="large" fullWidth disabled={isLoading}>
          {t.submit}
        </Button>
        <Divider>
          <Typography variant="body2" color="textSecondary">
            {t.newHere}
          </Typography>
        </Divider>
        <Button href={ROUTES.SIGN_UP} variant="outlined" size="large" fullWidth>
          {t.openAccount}
        </Button>
      </Stack>
    </Box>
  );
}
