import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import Box from "@mui/material/Box";
import Skeleton from "@mui/material/Skeleton";
import AccountCard from "@/components/accounts/AccountCard";
import EmptyState from "@/components/shared/EmptyState";
import { accountsContent as t } from "@/resources/accounts";
import { AccountsState } from "@/types/account";

const grid = { display: "grid", gap: { xs: 2, sm: 3 }, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" } } as const;

// The member's accounts, the same on home and on the accounts page.
export default function AccountCards({ accounts, balancesHidden }: Omit<AccountsState, "today">) {
  if (!accounts) {
    return (
      <Box role="status" aria-label={t.loading} aria-busy="true" sx={grid}>
        <Skeleton variant="rounded" height={224} />
        <Skeleton variant="rounded" height={224} />
      </Box>
    );
  }
  if (!accounts.length) return <EmptyState testId="accounts-empty" icon={<AccountBalanceRounded />} text={t.empty} />;
  return (
    <Box component="ul" data-testid="accounts" sx={{ ...grid, listStyle: "none", m: 0, p: 0 }}>
      {accounts.map((account) => (
        <AccountCard key={account.id} account={account} balancesHidden={balancesHidden} />
      ))}
    </Box>
  );
}
