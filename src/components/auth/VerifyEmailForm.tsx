"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AUTH_API, AUTH_QUERY_KEYS, AUTH_RULES, EMAIL_NOT_SENT_KEY, PENDING_EMAIL_KEY } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { useStoredValue } from "@/hooks/useStoredValue";
import { verifyEmailContent as t } from "@/resources/auth";
import { MessageResponse } from "@/utils/enum";

export default function VerifyEmailForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const verify = useHttp();
  const resend = useHttp();
  // The email the code was sent to, kept in this tab by sign-up or sign-in.
  const knownEmail = useStoredValue(PENDING_EMAIL_KEY);
  // Sign-up or sign-in said that its email couldn't be sent (D48). Until a
  // new one is asked for, also after a reload.
  const wasNotSent = useStoredValue(EMAIL_NOT_SENT_KEY) !== null;
  const [isSentAgain, setIsSentAgain] = useState(false);
  const isNotSent = wasNotSent && !isSentAgain;
  const [typedEmail, setTypedEmail] = useState("");
  const email = knownEmail ?? typedEmail;
  const [code, setCode] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState<number>(AUTH_RULES.RESEND_COOLDOWN_SECONDS);

  // The right code, but no membership (D96): the application is gone, so the
  // form is replaced and only a new start is offered.
  const [isNotOpened, setIsNotOpened] = useState(false);
  const notOpenedTitle = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (isNotOpened) notOpenedTitle.current?.focus();
  }, [isNotOpened]);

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
        sessionStorage.removeItem(EMAIL_NOT_SENT_KEY);
        const data = res.data.data as { redirectTo?: string };
        router.replace(data.redirectTo ?? ROUTES.DASHBOARD);
      },
      errorRes: (res) => {
        if (res.data.message !== MessageResponse.NotOpened) return;
        sessionStorage.removeItem(PENDING_EMAIL_KEY);
        sessionStorage.removeItem(EMAIL_NOT_SENT_KEY);
        setIsNotOpened(true);
        return false;
      },
    });
  };

  const onResend = () => {
    setNotice(null);
    resend.sendHttpRequest({
      requestConfig: { url: AUTH_API.RESEND_CODE, method: "POST", body: { email: email.trim().toLowerCase() } },
      successRes: () => {
        sessionStorage.removeItem(EMAIL_NOT_SENT_KEY);
        setIsSentAgain(true);
        setNotice(t.resent);
        setCooldown(AUTH_RULES.RESEND_COOLDOWN_SECONDS);
      },
    });
  };

  const error = verify.error ?? resend.error;

  if (isNotOpened) {
    return (
      <Stack spacing={3} data-testid="not-opened">
        <Typography ref={notOpenedTitle} variant="h1" tabIndex={-1}>
          {t.notOpened}
        </Typography>
        <Button href={ROUTES.SIGN_UP} variant="contained" size="large" fullWidth>
          {t.startAgain}
        </Button>
      </Stack>
    );
  }

  return (
    <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-labelledby="verify-title">
      <Stack spacing={1} sx={{ mb: 3 }}>
        <Typography id="verify-title" variant="h1">
          {t.title}
        </Typography>
        <Typography color="textSecondary" data-testid="verify-sent-to" sx={{ overflowWrap: "anywhere" }}>
          {knownEmail ? (isNotSent ? t.subtitleNotSent(knownEmail) : t.subtitle(knownEmail)) : t.subtitleNoEmail}
        </Typography>
      </Stack>

      {error && (
        <Alert severity="error" role="alert" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}
      {isNotSent && !error && (
        <Alert severity="error" role="alert" data-testid="email-not-sent" sx={{ mb: 3 }}>
          {t.notSent}
        </Alert>
      )}
      {notice && (
        <Alert severity="info" role="status" sx={{ mb: 3 }}>
          {notice}
        </Alert>
      )}

      <Stack spacing={3}>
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
        {isNotSent ? (
          <Button variant="outlined" fullWidth onClick={onResend} disabled={resend.isLoading || !email}>
            {t.sendAgain}
          </Button>
        ) : (
          <Button variant="text" fullWidth onClick={onResend} disabled={cooldown > 0 || resend.isLoading || !email}>
            {cooldown > 0 ? t.resendIn(cooldown) : t.resend}
          </Button>
        )}
        <Typography sx={{ textAlign: "center" }}>
          <Link href={ROUTES.SIGN_IN} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, px: 0.5 }}>
            {t.backToSignIn}
          </Link>
        </Typography>
      </Stack>
    </Box>
  );
}
