"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { FormEvent, useState } from "react";
import CodeInput from "@/components/auth/CodeInput";
import { AUTH_RULES, EMPTY_CODE } from "@/constants/auth";
import { useHttp } from "@/hooks/useHttp";
import { mfaContent, mfaSetupContent as t } from "@/resources/auth";
import { MfaSetupPanelProps } from "@/types/security";

// QR code, setup key and the code that proves the app works, for members
// and staff. The QR code is an image made by our server.
export default function MfaSetupPanel({ setup, confirmUrl, onConfirmed, onCancel, onExpired }: MfaSetupPanelProps) {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const [digits, setDigits] = useState<string[]>(EMPTY_CODE);
  const [fieldError, setFieldError] = useState<string | null>(null);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const code = digits.join("");
    const isComplete = code.length === AUTH_RULES.CODE_LENGTH;
    setFieldError(isComplete ? null : mfaContent.codeError);
    if (!isComplete) return;
    sendHttpRequest({
      requestConfig: { url: confirmUrl, method: "POST", body: { code } },
      successRes: (res) => onConfirmed((res.data.data as { recoveryCodes: string[] }).recoveryCodes),
      errorRes: (res) => {
        if (res.status === 401) onExpired?.();
        setDigits(EMPTY_CODE);
        document.getElementById("mfa-setup-code-1")?.focus();
      },
    });
  };

  return (
    <Box component="form" method="post" noValidate onSubmit={onSubmit} aria-label={t.code}>
      <Stack spacing={3}>
        <Typography>{t.steps}</Typography>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={3} sx={{ alignItems: { xs: "center", sm: "flex-start" } }}>
          {/* A data: URL made by our server; next/image has nothing to optimise. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={setup.qrCodeDataUrl} alt={t.qrAlt} width={200} height={200} data-testid="mfa-qr" />
          <Stack spacing={1} sx={{ minWidth: 0, width: "100%" }}>
            <Typography id="mfa-key-label" variant="subtitle2">
              {t.key}
            </Typography>
            <Typography
              component="code"
              aria-labelledby="mfa-key-label"
              data-testid="mfa-key"
              sx={{ fontFamily: "monospace", fontSize: "1.125rem", overflowWrap: "anywhere", userSelect: "all", bgcolor: "surfaceContainer", borderRadius: 1, p: 1.5 }}
            >
              {setup.key.match(/.{1,4}/g)?.join(" ")}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t.keyHelp}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t.expires(Math.round(setup.expiresInSeconds / 60))}
            </Typography>
          </Stack>
        </Stack>
        {error && (
          <Alert severity="error" role="alert" data-testid="mfa-setup-error">
            {error}
          </Alert>
        )}
        <CodeInput id="mfa-setup-code" label={t.code} digits={digits} onChange={setDigits} error={fieldError} />
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
          <Button type="submit" variant="contained" disabled={isLoading}>
            {t.confirm}
          </Button>
          {onCancel && (
            <Button variant="text" onClick={onCancel}>
              {t.cancel}
            </Button>
          )}
        </Stack>
      </Stack>
    </Box>
  );
}
