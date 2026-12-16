"use client";

import ContentCopyRounded from "@mui/icons-material/ContentCopyRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useLayoutEffect, useRef, useState } from "react";
import { mfaSetupContent as t } from "@/resources/auth";
import { RecoveryCodesProps } from "@/types/security";

// Shown once, right after they are made. Never stored by this page.
export default function RecoveryCodes({ codes, doneLabel, onDone }: RecoveryCodesProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [copyResult, setCopyResult] = useState<string | null>(null);

  // This replaces the form the keyboard was in, so focus moves here,
  // before it is drawn: later, it would take focus back from someone already
  // pressing Tab.
  useLayoutEffect(() => heading.current?.focus(), []);

  const onCopy = () =>
    navigator.clipboard.writeText(codes.join("\n")).then(
      () => setCopyResult(t.copied),
      () => setCopyResult(t.copyFailed),
    );

  return (
    <Stack spacing={2}>
      <Typography ref={heading} tabIndex={-1} variant="h3" sx={{ outline: "none" }}>
        {t.recoveryTitle}
      </Typography>
      <Typography>{t.recoveryIntro}</Typography>
      <Box
        component="ul"
        aria-label={t.recoveryListLabel}
        data-testid="recovery-codes"
        sx={{ listStyle: "none", m: 0, p: 2, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(132px, 1fr))", gap: 1, bgcolor: "surfaceContainer", borderRadius: 1 }}
      >
        {codes.map((code) => (
          <Typography component="li" key={code} sx={{ fontFamily: "monospace", fontSize: "1.125rem", whiteSpace: "nowrap" }}>
            {code}
          </Typography>
        ))}
      </Box>
      {copyResult && (
        <Alert severity="info" role="status">
          {copyResult}
        </Alert>
      )}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <Button variant="contained" onClick={onDone}>
          {doneLabel}
        </Button>
        <Button variant="outlined" startIcon={<ContentCopyRounded />} onClick={onCopy}>
          {t.copy}
        </Button>
      </Stack>
    </Stack>
  );
}
