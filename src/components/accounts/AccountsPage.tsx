"use client";

import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import AccountCards from "@/components/accounts/AccountCards";
import HideBalancesButton from "@/components/accounts/HideBalancesButton";
import MemberPage from "@/components/dashboard/MemberPage";
import LoadError from "@/components/shared/LoadError";
import MoveMoneyButton from "@/components/shared/MoveMoneyButton";
import { useAccounts } from "@/hooks/useAccounts";
import { ROUTES } from "@/constants/routes";
import { accountsContent as t } from "@/resources/accounts";
import { memberDisputesContent as disputesContent } from "@/resources/disputes";

export default function AccountsPage() {
  const { accounts, balancesHidden, error, load } = useAccounts();
  return (
    <MemberPage>
      <Stack direction="row" useFlexGap sx={{ justifyContent: "space-between", alignItems: "flex-end", flexWrap: "wrap", gap: 1 }}>
        <Stack spacing={1}>
          <Typography variant="h1">{t.title}</Typography>
          <Typography color="textSecondary">{t.intro}</Typography>
        </Stack>
        <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
          {accounts && accounts.length > 0 && <HideBalancesButton />}
          <MoveMoneyButton />
        </Stack>
      </Stack>
      {error && <LoadError message={error} onRetry={load} />}
      {(accounts || !error) && <AccountCards accounts={accounts} balancesHidden={balancesHidden} />}
      {/* Phase 6B (design.md §7): disputes belong to Accounts. */}
      <Card component="section" aria-labelledby="your-disputes-title" data-testid="your-disputes">
        <CardContent sx={{ p: { xs: 2, sm: 3 }, "&:last-child": { pb: { xs: 2, sm: 3 } } }}>
          <Typography id="your-disputes-title" variant="h2" sx={{ fontSize: "1.25rem", mb: 0.5 }}>{disputesContent.link}</Typography>
          <Typography color="textSecondary" sx={{ mb: 1 }}>{disputesContent.linkText}</Typography>
          <Link href={ROUTES.DISPUTES} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48 }} data-testid="your-disputes-link">
            {disputesContent.open}
          </Link>
        </CardContent>
      </Card>
    </MemberPage>
  );
}
