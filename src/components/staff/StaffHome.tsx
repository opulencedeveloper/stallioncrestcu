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
import { useHttp } from "@/hooks/useHttp";
import { staffHomeContent as t, staffRoleLabels } from "@/resources/staff";
import { StaffProfile } from "@/types/security";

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
              <Typography color="text.secondary">
                {t.role}:{" "}
                <Box component="span" data-testid="staff-role" sx={{ fontWeight: 600, color: "text.primary" }}>
                  {staffRoleLabels[profile.role]}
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
          <Card component="section" aria-labelledby="staff-tools-title">
            <CardContent sx={{ p: 3 }}>
              <Typography id="staff-tools-title" variant="h2" sx={{ fontSize: "1.375rem", mb: 1 }}>
                {t.toolsTitle}
              </Typography>
              <Typography color="text.secondary">{t.toolsNote}</Typography>
            </CardContent>
          </Card>
        </Stack>
      </Container>
    </Box>
  );
}
