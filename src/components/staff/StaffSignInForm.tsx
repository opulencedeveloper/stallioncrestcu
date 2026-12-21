"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import PasswordField from "@/components/auth/PasswordField";
import FocusedError from "@/components/shared/FocusedError";
import { AUTH_RULES, STAFF_API } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useFocusFirstError } from "@/hooks/useFocusFirstError";
import { useHttp } from "@/hooks/useHttp";
import { staffSignInContent as t } from "@/resources/staff";
import { MessageResponse } from "@/utils/enum";

// No sign-up and no password reset here: staff accounts come from the seed.
export default function StaffSignInForm() {
  const router = useRouter();
  const { isLoading, error, sendHttpRequest } = useHttp();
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
    sendHttpRequest({
      requestConfig: { url: STAFF_API.SIGN_IN, method: "POST", body: { email: email.trim().toLowerCase(), password } },
      successRes: (res) => router.push(res.data.message === MessageResponse.MfaSetupRequired ? ROUTES.STAFF_SETUP_MFA : ROUTES.STAFF_MFA),
    });
  };

  return (
    <Box ref={form} component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="staff-sign-in-title">
      <Stack spacing={1} sx={{ mb: 3, alignItems: "flex-start" }}>
        <Chip label={t.chip} color="primary" size="small" />
        <Typography id="staff-sign-in-title" variant="h1">
          {t.title}
        </Typography>
        <Typography color="textSecondary">{t.subtitle}</Typography>
      </Stack>
      {error && (
        <FocusedError testId="sign-in-error">{error}</FocusedError>
      )}
      <Stack spacing={3}>
        <TextField
          id="staff-email"
          label={t.email}
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={Boolean(fieldErrors.email)}
          helperText={fieldErrors.email}
          required
        />
        <PasswordField
          id="staff-password"
          label={t.password}
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={Boolean(fieldErrors.password)}
          helperText={fieldErrors.password}
          required
        />
        <Button type="submit" variant="contained" size="large" fullWidth disabled={isLoading}>
          {t.submit}
        </Button>
      </Stack>
    </Box>
  );
}
