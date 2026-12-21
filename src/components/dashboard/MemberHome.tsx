"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import AccountCards from "@/components/accounts/AccountCards";
import HideBalancesButton from "@/components/accounts/HideBalancesButton";
import MemberPage from "@/components/dashboard/MemberPage";
import RecentTransactions from "@/components/dashboard/RecentTransactions";
import LoadError from "@/components/shared/LoadError";
import MoveMoneyButton from "@/components/shared/MoveMoneyButton";
import { ROUTES } from "@/constants/routes";
import { useAccounts } from "@/hooks/useAccounts";
import { useMemberProfile } from "@/hooks/useMemberProfile";
import { dashboardContent as t } from "@/resources/dashboard";
import { memberDetailsContent as details } from "@/resources/membership";

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "America/New_York" });

export default function MemberHome() {
  const { profile, error: profileError, load: loadProfile } = useMemberProfile();
  const { accounts, balancesHidden, error, load } = useAccounts();

  return (
    <MemberPage>
      {profileError && <LoadError message={profileError} onRetry={loadProfile} />}
      <Stack direction="row" useFlexGap sx={{ justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 2 }}>
        {profile ? (
        <Stack spacing={1} sx={{ minWidth: 0 }}>
          <Typography variant="h1" data-testid="member-greeting" sx={{ overflowWrap: "anywhere" }}>
            {t.greeting(profile.firstName)}
          </Typography>
          <Typography color="textSecondary">
            {t.memberNumberLabel}: <Box component="span" className="tabular" data-testid="member-number" sx={{ fontWeight: 600, color: "text.primary" }}>{profile.memberNumber}</Box>
          </Typography>
          <Typography color="textSecondary">
            {t.memberSince} {dateFormat.format(new Date(profile.memberSince))}
          </Typography>
        </Stack>
      ) : (
        !profileError && (
          <Stack spacing={1} role="status" aria-label={t.loading} aria-busy="true" sx={{ flex: "1 1 280px" }}>
            <Skeleton variant="text" sx={{ fontSize: "2rem", maxWidth: 360 }} />
            <Skeleton variant="text" sx={{ maxWidth: 280 }} />
            <Skeleton variant="text" sx={{ maxWidth: 220 }} />
          </Stack>
        )
      )}
        <MoveMoneyButton />
      </Stack>

      {profile?.needsDetails && (
        <Card component="section" aria-labelledby="finish-details-title" data-testid="finish-details">
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Stack spacing={1.5} sx={{ alignItems: "flex-start" }}>
              <Typography id="finish-details-title" variant="h2" sx={{ fontSize: "1.375rem" }}>{details.finishTitle}</Typography>
              <Typography color="textSecondary">{details.finishCard}</Typography>
              <Button href={ROUTES.YOUR_DETAILS} variant="contained">{details.finishButton}</Button>
            </Stack>
          </CardContent>
        </Card>
      )}

      <Stack component="section" spacing={2} aria-labelledby="accounts-title">
        <Stack direction="row" useFlexGap sx={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap" }}>
          <Typography id="accounts-title" variant="h2" sx={{ fontSize: "1.375rem" }}>
            {t.accountsTitle}
          </Typography>
          {accounts && accounts.length > 0 && <HideBalancesButton />}
        </Stack>
        {error && <LoadError message={error} onRetry={load} />}
        {(accounts || !error) && <AccountCards accounts={accounts} balancesHidden={balancesHidden} />}
      </Stack>

      {accounts && accounts.length > 0 && (
        <Card component="section" aria-labelledby="recent-title">
          <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
            <Typography id="recent-title" variant="h2" sx={{ fontSize: "1.375rem", mb: 2 }}>
              {t.recentTitle}
            </Typography>
            <RecentTransactions accounts={accounts} hidden={balancesHidden} />
          </CardContent>
        </Card>
      )}
    </MemberPage>
  );
}
