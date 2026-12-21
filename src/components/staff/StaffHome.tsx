"use client";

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
import { STAFF_API } from "@/constants/auth";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { staffHomeContent as t, staffRoleLabel } from "@/resources/staff";
import { StaffProfile } from "@/types/security";
import { StaffRole } from "@/utils/enum";

// One tool the role may use, as a card with its way in.
function ToolCard({ title, href, testId, children }: { title: string; href: string; testId: string; children: string }) {
  return (
    <Card component="li" data-testid={testId}>
      <CardContent sx={{ p: 3, "&:last-child": { pb: 3 } }}>
        <Typography variant="h3" sx={{ fontSize: "1.125rem", fontWeight: 600, mb: 1 }}>{title}</Typography>
        <Typography color="textSecondary" sx={{ mb: 2 }}>{children}</Typography>
        <Button href={href} variant="outlined">{t.open(title)}</Button>
      </CardContent>
    </Card>
  );
}

export default function StaffHome() {
  const { error, sendHttpRequest } = useHttp();
  const [profile, setProfile] = useState<StaffProfile | null>(null);

  const load = useCallback(
    () => sendHttpRequest({ requestConfig: { url: STAFF_API.ME, method: "GET" }, successRes: (res) => setProfile(res.data.data as StaffProfile) }),
    [sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3} aria-busy={!profile && !error}>
          {error && (
            <Alert severity="error" role="alert" action={<Button color="inherit" onClick={load}>{t.tryAgain}</Button>}>
              {error}
            </Alert>
          )}
          {profile && (
            <Stack spacing={1}>
              <Typography variant="h1" data-testid="staff-greeting">
                {t.greeting(profile.name)}
              </Typography>
              <Typography color="textSecondary">
                {t.role}:{" "}
                <Box component="span" data-testid="staff-role" sx={{ fontWeight: 600, color: "text.primary" }}>
                  {staffRoleLabel(profile.role)}
                </Box>
              </Typography>
            </Stack>
          )}
          {!profile && !error && (
            <Stack spacing={1} role="status" aria-label={t.loading}>
              <Skeleton variant="text" sx={{ fontSize: "2rem", maxWidth: 360 }} />
              <Skeleton variant="text" sx={{ maxWidth: 220 }} />
            </Stack>
          )}
          <Box component="section" aria-labelledby="staff-tools-title">
            <Typography id="staff-tools-title" variant="h2" sx={{ fontSize: "1.375rem", mb: 0.5 }}>
              {t.toolsTitle}
            </Typography>
            <Typography color="textSecondary" sx={{ mb: 2 }}>{t.toolsNote}</Typography>
            {!profile && !error && <Skeleton variant="rounded" height={140} sx={{ maxWidth: 480 }} />}
            {profile && (
              <Box component="ul" data-testid="staff-tools" sx={{ listStyle: "none", m: 0, p: 0, display: "grid", gap: 2, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" } }}>
                {profile.tools.members && (
                  <ToolCard testId="staff-tool-members" title={t.membersTool} href={ROUTES.STAFF_MEMBERS}>
                    {[t.membersToolText, profile.tools.holds && t.membersToolHolds, (profile.tools.lock || profile.tools.revokeSessions) && t.membersToolLock].filter(Boolean).join(" ")}
                  </ToolCard>
                )}
                {profile.tools.checkDeposits && (
                  <ToolCard testId="staff-tool-deposits" title={t.depositsTool} href={ROUTES.STAFF_CHECK_DEPOSITS}>
                    {t.depositsToolText}
                  </ToolCard>
                )}
                {profile.tools.reversals && (
                  <ToolCard testId="staff-tool-reversals" title={t.reversalsTool} href={ROUTES.STAFF_REVERSALS}>
                    {profile.tools.approveReversals ? t.reversalsToolQueue : t.reversalsToolMine}
                  </ToolCard>
                )}
                {profile.tools.cash && (
                  <ToolCard testId="staff-tool-cash" title={t.cashTool} href={ROUTES.STAFF_CASH}>
                    {profile.tools.approveCash ? t.cashToolQueue : t.cashToolMine}
                  </ToolCard>
                )}
                {profile.tools.disputes && (
                  <ToolCard testId="staff-tool-disputes" title={t.disputesTool} href={ROUTES.STAFF_DISPUTES}>
                    {t.disputesToolText}
                  </ToolCard>
                )}
                {profile.tools.audit && (
                  <ToolCard testId="staff-tool-audit" title={t.auditTool} href={ROUTES.STAFF_AUDIT}>
                    {profile.role === StaffRole.Support ? t.auditToolOwn : t.auditToolAll}
                  </ToolCard>
                )}
              </Box>
            )}
          </Box>
        </Stack>
      </Container>
    </Box>
  );
}
