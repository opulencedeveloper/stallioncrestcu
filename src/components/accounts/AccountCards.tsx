import AccountBalanceRounded from "@mui/icons-material/AccountBalanceRounded";
import AddRounded from "@mui/icons-material/AddRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import AccountCard from "@/components/accounts/AccountCard";
import EmptyState from "@/components/shared/EmptyState";
import { ROUTES } from "@/constants/routes";
import { accountsContent as t } from "@/resources/accounts";
import { certificateContent as c } from "@/resources/certificates";
import { AccountsState } from "@/types/account";
import { AccountType } from "@/utils/enum";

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
  const main = accounts.filter(({ type }) => type !== AccountType.Certificate);
  const certificates = accounts.filter(({ type }) => type === AccountType.Certificate);
  return (
    <Stack spacing={3}>
      <Box component="ul" data-testid="accounts" sx={{ ...grid, listStyle: "none", m: 0, p: 0 }}>
        {main.map((account) => (
          <AccountCard key={account.id} account={account} balancesHidden={balancesHidden} />
        ))}
      </Box>
      {/* Certificates in their own group under checking and savings (design.md, Phase 5B). */}
      <Stack component="section" spacing={2} aria-labelledby="certificates-title">
        <Typography id="certificates-title" variant="h2" sx={{ fontSize: "1.25rem" }}>{c.group}</Typography>
        {certificates.length > 0 && (
          <Box component="ul" data-testid="certificates" sx={{ ...grid, listStyle: "none", m: 0, p: 0 }}>
            {certificates.map((account) => (
              <AccountCard key={account.id} account={account} balancesHidden={balancesHidden} />
            ))}
          </Box>
        )}
        <Button variant="outlined" href={ROUTES.OPEN_CERTIFICATE} startIcon={<AddRounded />} sx={{ alignSelf: "flex-start" }} data-testid="open-certificate">
          {c.open}
        </Button>
      </Stack>
    </Stack>
  );
}
