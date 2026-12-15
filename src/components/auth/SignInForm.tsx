"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useState } from "react";
import PasswordField from "@/components/auth/PasswordField";
import { AUTH_API, AUTH_QUERY_KEYS, AUTH_RULES, PENDING_EMAIL_KEY } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { signInContent as t } from "@/resources/auth";
import { MessageResponse } from "@/utils/enum";

export default function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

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
          sessionStorage.setItem(PENDING_EMAIL_KEY, email.trim().toLowerCase());
          router.push(ROUTES.VERIFY_EMAIL);
          return;
        }
        const data = res.data.data as { redirectTo?: string };
        router.replace(data.redirectTo ?? ROUTES.DASHBOARD);
      },
    });
  };

  return (
    <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="sign-in-title">
      <Stack spacing={1} sx={{ mb: 3 }}>
        <Typography id="sign-in-title" variant="h1">
          {t.title}
        </Typography>
        <Typography color="text.secondary">{t.subtitle}</Typography>
      </Stack>

      {error && (
        <Alert severity="error" role="alert" data-testid="sign-in-error" sx={{ mb: 3 }}>
          {error}
        </Alert>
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
        <PasswordField
          id="sign-in-password"
          label={t.password}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={Boolean(fieldErrors.password)}
          helperText={fieldErrors.password ?? t.forgotLater}
          required
          fullWidth
        />
        <Button type="submit" variant="contained" size="large" fullWidth disabled={isLoading}>
          {t.submit}
        </Button>
        <Divider>
          <Typography variant="body2" color="text.secondary">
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
