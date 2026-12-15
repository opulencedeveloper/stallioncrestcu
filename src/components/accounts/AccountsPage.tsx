"use client";

import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import AccountCards from "@/components/accounts/AccountCards";
import HideBalancesButton from "@/components/accounts/HideBalancesButton";
import MemberPage from "@/components/dashboard/MemberPage";
import LoadError from "@/components/shared/LoadError";
import MoveMoneyButton from "@/components/shared/MoveMoneyButton";
import { useAccounts } from "@/hooks/useAccounts";
import { accountsContent as t } from "@/resources/accounts";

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
    </MemberPage>
  );
}
