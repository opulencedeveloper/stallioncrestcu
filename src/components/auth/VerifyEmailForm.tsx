"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";
import { AUTH_API, AUTH_QUERY_KEYS, AUTH_RULES, PENDING_EMAIL_KEY } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { verifyEmailContent as t } from "@/resources/auth";

// sessionStorage has no change events within a tab worth following here.
const subscribeNothing = () => () => {};

export default function VerifyEmailForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const verify = useHttp();
  const resend = useHttp();
  // The email the code was sent to, kept in this tab by sign-up or sign-in.
  // Read after hydration (null on the server), so the markup always matches.
  const knownEmail = useSyncExternalStore(
    subscribeNothing,
    () => sessionStorage.getItem(PENDING_EMAIL_KEY),
    () => null,
  );
  const [typedEmail, setTypedEmail] = useState("");
  const email = knownEmail ?? typedEmail;
  const [code, setCode] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState<number>(AUTH_RULES.RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setNotice(null);
    if (!new RegExp(`^\\d{${AUTH_RULES.CODE_LENGTH}}$`).test(code.trim())) {
      setFieldError(`The code is ${AUTH_RULES.CODE_LENGTH} digits`);
      return;
    }
    setFieldError(null);
    verify.sendHttpRequest({
      requestConfig: {
        url: AUTH_API.VERIFY_EMAIL,
        method: "POST",
        body: {
          email: email.trim().toLowerCase(),
          code: code.trim(),
          ...(searchParams.get(AUTH_QUERY_KEYS.REDIRECT_TO) && { redirectTo: searchParams.get(AUTH_QUERY_KEYS.REDIRECT_TO) }),
        },
      },
      successRes: (res) => {
        sessionStorage.removeItem(PENDING_EMAIL_KEY);
        const data = res.data.data as { redirectTo?: string };
        router.replace(data.redirectTo ?? ROUTES.DASHBOARD);
      },
    });
  };

  const onResend = () => {
    setNotice(null);
    resend.sendHttpRequest({
      requestConfig: { url: AUTH_API.RESEND_CODE, method: "POST", body: { email: email.trim().toLowerCase() } },
      successRes: () => {
        setNotice(t.resent);
        setCooldown(AUTH_RULES.RESEND_COOLDOWN_SECONDS);
      },
    });
  };

  const error = verify.error ?? resend.error;

  return (
    <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="verify-title">
      <Stack spacing={1} sx={{ mb: 3 }}>
        <Typography id="verify-title" variant="h1">
          {t.title}
        </Typography>
        <Typography color="text.secondary">{knownEmail ? t.subtitle(knownEmail) : t.subtitleNoEmail}</Typography>
      </Stack>

      {error && (
        <Alert severity="error" role="alert" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}
      {notice && (
        <Alert severity="info" role="status" sx={{ mb: 3 }}>
          {notice}
        </Alert>
      )}

      <Stack spacing={3}>
        <Button href={ROUTES.DEMO_INBOX} variant="outlined" fullWidth>
          {t.openInbox}
        </Button>
        {!knownEmail && (
          <TextField
            id="verify-email"
            label={t.email}
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setTypedEmail(event.target.value)}
            required
          />
        )}
        <TextField
          id="verify-code"
          label={t.code}
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, AUTH_RULES.CODE_LENGTH))}
          error={Boolean(fieldError)}
          helperText={fieldError ?? t.codeHelp}
          autoComplete="one-time-code"
          required
          slotProps={{ htmlInput: { inputMode: "numeric", pattern: "[0-9]*", maxLength: AUTH_RULES.CODE_LENGTH } }}
        />
        <Button type="submit" variant="contained" size="large" fullWidth disabled={verify.isLoading}>
          {t.submit}
        </Button>
        <Button variant="text" fullWidth onClick={onResend} disabled={cooldown > 0 || resend.isLoading || !email}>
          {cooldown > 0 ? t.resendIn(cooldown) : t.resend}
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
