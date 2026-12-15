"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useState } from "react";
import SecuritySection from "@/components/security/SecuritySection";
import { SECURITY_API } from "@/constants/auth";
import { useHttp } from "@/hooks/useHttp";
import { useSessionEnd } from "@/hooks/useSessionEnd";
import { securityContent as t } from "@/resources/security";
import { ActiveSession } from "@/types/security";

const timeFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export default function ActiveSessions() {
  const leave = useSessionEnd();
  const loader = useHttp();
  const { isLoading, error, sendHttpRequest } = useHttp();
  const { sendHttpRequest: load } = loader;
  const [sessions, setSessions] = useState<ActiveSession[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      load({
        requestConfig: { url: SECURITY_API.SESSIONS, method: "GET" },
        successRes: (res) => setSessions((res.data.data as { sessions: ActiveSession[] }).sessions),
      }),
    [load],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const endOne = (session: ActiveSession) => {
    setNotice(null);
    sendHttpRequest({
      requestConfig: { url: `${SECURITY_API.SESSIONS}/${session.id}`, method: "DELETE" },
      successRes: () => {
        if (session.isCurrent) {
          leave();
          return;
        }
        setNotice(t.signedOutOne);
        refresh();
      },
    });
  };

  const endOthers = () => {
    setNotice(null);
    sendHttpRequest({
      requestConfig: { url: SECURITY_API.SESSIONS_REVOKE_OTHERS, method: "POST" },
      successRes: () => {
        setNotice(t.signedOutOthers);
        refresh();
      },
    });
  };

  const failure = loader.error ?? error;
  return (
    <SecuritySection id="sessions" title={t.sessionsTitle} intro={t.sessionsIntro}>
      {failure && (
        <Alert severity="error" role="alert" action={<Button color="inherit" onClick={refresh}>{t.tryAgain}</Button>}>
          {failure}
        </Alert>
      )}
      {notice && (
        <Alert severity="success" role="status" data-testid="sessions-notice">
          {notice}
        </Alert>
      )}
      {!sessions && !loader.error && (
        <Stack spacing={1} role="status" aria-label={t.sessionsLoading} aria-busy="true">
          <Skeleton variant="rounded" height={72} />
          <Skeleton variant="rounded" height={72} />
        </Stack>
      )}
      {sessions && (
        <Box component="ul" data-testid="sessions-list" sx={{ listStyle: "none", m: 0, p: 0 }}>
          {sessions.map((session) => (
            <Stack
              component="li"
              key={session.id}
              data-testid="session-item"
              direction={{ xs: "column", sm: "row" }}
              spacing={1}
              sx={{ py: 1.5, borderTop: 1, borderColor: "outlineVariant", justifyContent: "space-between", alignItems: { xs: "flex-start", sm: "center" } }}
            >
              <Box sx={{ minWidth: 0 }}>
                <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", flexWrap: "wrap" }}>
                  <Typography sx={{ fontWeight: 600, overflowWrap: "anywhere" }}>{session.label}</Typography>
                  {session.isCurrent && <Chip size="small" color="primary" label={t.thisDevice} />}
                </Stack>
                <Typography variant="body2" color="textSecondary">
                  {t.network} {session.ipPrefix}
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  {t.lastUsed} {timeFormat.format(new Date(session.lastUsedAt))}
                </Typography>
              </Box>
              <Button variant="outlined" onClick={() => endOne(session)} disabled={isLoading} aria-label={t.signOutOne(session.isCurrent ? t.thisDevice.toLowerCase() : session.label)}>
                {t.signOutThis}
              </Button>
            </Stack>
          ))}
        </Box>
      )}
      {/* Always here: a browser that signed out is not in the list, but stays known until it is forgotten (D26). */}
      <Box sx={{ display: "flex", flexDirection: "column", gap: 1, alignItems: { sm: "flex-start" } }}>
        <Typography variant="body2" color="textSecondary">
          {t.signOutOthersHint}
        </Typography>
        <Button variant="contained" onClick={endOthers} disabled={isLoading}>
          {t.signOutOthers}
        </Button>
      </Box>
    </SecuritySection>
  );
}
