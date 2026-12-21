"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { FormEvent, useEffect, useState } from "react";
import { AUTH_API, AUTH_RULES, RESET_EMAIL_KEY } from "@/constants/auth";
import FocusedError from "@/components/shared/FocusedError";
import { ROUTES } from "@/constants/routes";
import { useFocusFirstError } from "@/hooks/useFocusFirstError";
import { useHttp } from "@/hooks/useHttp";
import { forgotPasswordContent as t } from "@/resources/auth";

// The page says the same thing for every email (D48): whether it belongs to
// a member never shows here.
export default function ForgotPasswordForm() {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<{ email?: string }>({});
  const form = useFocusFirstError(errors);
  const [isSent, setIsSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    const isValid = AUTH_RULES.EMAIL_PATTERN.test(address);
    setErrors(isValid ? {} : { email: "Enter a valid email address" });
    if (!isValid) return;
    sendHttpRequest({
      requestConfig: { url: AUTH_API.FORGOT_PASSWORD, method: "POST", body: { email: address } },
      successRes: () => {
        sessionStorage.setItem(RESET_EMAIL_KEY, address);
        setIsSent(true);
        setCooldown(AUTH_RULES.RESEND_COOLDOWN_SECONDS);
      },
    });
  };

  return (
    <Box ref={form} component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="forgot-title">
      <Stack spacing={1} sx={{ mb: 3 }}>
        <Typography id="forgot-title" variant="h1">
          {t.title}
        </Typography>
        <Typography color="textSecondary">{t.subtitle}</Typography>
      </Stack>

      {error && (
        <FocusedError testId="forgot-error">{error}</FocusedError>
      )}
      {isSent && !error && (
        <Alert severity="info" role="status" data-testid="forgot-sent" sx={{ mb: 3 }}>
          {t.sent}
        </Alert>
      )}

      <Stack spacing={3}>
        <TextField
          id="forgot-email"
          label={t.email}
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={Boolean(errors.email)}
          helperText={errors.email}
          required
        />
        {isSent && (
          <Button href={ROUTES.RESET_PASSWORD} variant="contained" size="large" fullWidth>
            {t.enterCode}
          </Button>
        )}
        <Button type="submit" variant={isSent ? "text" : "contained"} size="large" fullWidth disabled={isLoading || cooldown > 0}>
          {cooldown > 0 ? t.resendIn(cooldown) : t.submit}
        </Button>
        <Typography sx={{ textAlign: "center" }}>
          <Link href={ROUTES.SIGN_IN} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, px: 0.5 }}>
            {t.backToSignIn}
          </Link>
        </Typography>
      </Stack>
    </Box>
  );
}
