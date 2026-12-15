"use client";

import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Container from "@mui/material/Container";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { MEMBER_API } from "@/constants/auth";
import { useHttp } from "@/hooks/useHttp";
import { dashboardContent as t } from "@/resources/dashboard";
import { AppDispatch, RootState } from "@/store/redux";
import { memberActions } from "@/store/redux/member-slice";
import { MemberProfile } from "@/types/member";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "America/New_York" });

export default function MemberHome() {
  const dispatch = useDispatch<AppDispatch>();
  const profile = useSelector((state: RootState) => state.member.profile);
  const { error, sendHttpRequest } = useHttp();

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url: MEMBER_API.ME, method: "GET" },
        successRes: (res) => dispatch(memberActions.setProfile(res.data.data as MemberProfile)),
      }),
    [dispatch, sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3} aria-busy={!profile && !error}>
          {error && (
            <Alert severity="error" role="alert" action={<Button color="inherit" onClick={load}>Try again</Button>}>
              {error}
            </Alert>
          )}
          {profile ? (
            <Stack spacing={1}>
              <Typography variant="h1" data-testid="member-greeting">
                {t.greeting(profile.firstName)}
              </Typography>
              <Typography color="text.secondary">
                {t.memberNumberLabel}: <Box component="span" className="tabular" data-testid="member-number" sx={{ fontWeight: 600, color: "text.primary" }}>{profile.memberNumber}</Box>
              </Typography>
              <Typography color="text.secondary">
                {t.memberSince} {dateFormat.format(new Date(profile.memberSince))}
              </Typography>
            </Stack>
          ) : (
            !error && (
              <Stack spacing={1} role="status" aria-label={t.loading}>
                <Skeleton variant="text" sx={{ fontSize: "2rem", maxWidth: 360 }} />
                <Skeleton variant="text" sx={{ maxWidth: 280 }} />
                <Skeleton variant="text" sx={{ maxWidth: 220 }} />
              </Stack>
            )
          )}

          <Card component="section" aria-labelledby="accounts-title">
            <CardContent sx={{ p: 3 }}>
              <Stack direction="row" spacing={2} sx={{ alignItems: "flex-start" }}>
                <Box sx={{ width: 48, height: 48, borderRadius: 2, display: "grid", placeItems: "center", bgcolor: "primary.light", color: "primary.dark", flex: "none" }}>
                  <AccountBalanceRounded aria-hidden="true" />
                </Box>
                <Box>
                  <Typography id="accounts-title" variant="h2" sx={{ fontSize: "1.375rem", mb: 1 }}>
                    {t.accountsTitle}
                  </Typography>
                  <Typography color="text.secondary" data-testid="accounts-pending">
                    {t.accountsPending}
                  </Typography>
                </Box>
              </Stack>
            </CardContent>
          </Card>
        </Stack>
      </Container>
    </Box>
  );
}
