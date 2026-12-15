"use client";

import MailOutlineRounded from "@mui/icons-material/MailOutlineRounded";
import RefreshRounded from "@mui/icons-material/RefreshRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useState } from "react";
import { DEMO_INBOX_API, RESET_EMAIL_KEY } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { useStoredValue } from "@/hooks/useStoredValue";
import { demoInboxContent as t } from "@/resources/dashboard";
import { DemoInboxMessage } from "@/types/member";

const timeFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

// MEM-010: messages for sign-ups started in this browser, plus security
// emails for accounts it has signed in to (D26).
export default function DemoInbox() {
  const { isLoading, error, sendHttpRequest } = useHttp();
  const isResetting = useStoredValue(RESET_EMAIL_KEY) !== null;
  const [messages, setMessages] = useState<DemoInboxMessage[] | null>(null);

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url: DEMO_INBOX_API.LIST, method: "GET" },
        successRes: (res) => setMessages((res.data.data as { messages: DemoInboxMessage[] }).messages),
      }),
    [sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 4, md: 6 } }}>
      <Container maxWidth="md">
        <Stack spacing={3}>
          <Stack spacing={1}>
            <Typography variant="h1">{t.title}</Typography>
            <Typography color="text.secondary">{t.intro}</Typography>
          </Stack>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <Button variant="contained" startIcon={<RefreshRounded />} onClick={load} disabled={isLoading}>
              {t.refresh}
            </Button>
            {isResetting && (
              <Button href={ROUTES.RESET_PASSWORD} variant="outlined">
                {t.backToReset}
              </Button>
            )}
            <Button href={ROUTES.VERIFY_EMAIL} variant="outlined">
              {t.backToVerify}
            </Button>
          </Stack>
          {error && (
            <Alert severity="error" role="alert">
              {error}
            </Alert>
          )}
          <Box aria-live="polite" aria-busy={messages === null && !error}>
            {messages === null && !error && (
              <Stack spacing={2} role="status" aria-label={t.loading}>
                <Skeleton variant="rounded" height={120} />
                <Skeleton variant="rounded" height={120} />
              </Stack>
            )}
            {messages?.length === 0 && (
              <Card>
                <CardContent sx={{ p: 3, display: "flex", gap: 2, alignItems: "center" }}>
                  <MailOutlineRounded aria-hidden="true" color="primary" />
                  <Typography>{t.empty}</Typography>
                </CardContent>
              </Card>
            )}
            {messages && messages.length > 0 && (
              <Stack component="ul" spacing={2} sx={{ listStyle: "none", p: 0, m: 0 }} data-testid="demo-inbox-list">
                {messages.map((message) => (
                  <Card component="li" key={message.id} data-testid="demo-inbox-message">
                    <CardContent sx={{ p: 3 }}>
                      <Typography variant="h2" sx={{ fontSize: "1.125rem", mb: 1 }}>
                        {message.subject}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, overflowWrap: "anywhere" }}>
                        {t.to}: {message.to} · {t.sent}: {timeFormat.format(new Date(message.sentAt))}
                      </Typography>
                      <Typography sx={{ whiteSpace: "pre-wrap" }} data-testid="demo-inbox-text">
                        {message.text}
                      </Typography>
                    </CardContent>
                  </Card>
                ))}
              </Stack>
            )}
          </Box>
        </Stack>
      </Container>
    </Box>
  );
}
