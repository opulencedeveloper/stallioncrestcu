"use client";

import GavelRounded from "@mui/icons-material/GavelRounded";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import EmptyState from "@/components/shared/EmptyState";
import LoadError from "@/components/shared/LoadError";
import StatusChip from "@/components/shared/StatusChip";
import { DISPUTE_API } from "@/constants/disputes";
import { ROUTES } from "@/constants/routes";
import { useAccountData } from "@/hooks/useAccountData";
import { accountsContent } from "@/resources/accounts";
import { disputeStatusTones, memberDisputesContent as t, memberDisputeStatusNames } from "@/resources/disputes";
import { MemberDispute } from "@/types/dispute";
import { formatEventTime } from "@/utils/date";

// The member's disputes, newest first, with their states in plain words
// (D76; design.md, Phase 6B). Reached from Accounts, which stays marked.
export default function DisputesPage() {
  const { data, error, load } = useAccountData<{ disputes: MemberDispute[] }>(DISPUTE_API.LIST);
  const disputes = data?.disputes ?? null;
  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.ACCOUNTS} label={accountsContent.title} />
        <Typography variant="h1">{t.title}</Typography>
        <Typography color="textSecondary">{t.intro}</Typography>
      </Stack>
      <Card>
        <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
          {error && <LoadError message={error} onRetry={load} />}
          {!disputes && !error && <RowsSkeleton label={t.loading} />}
          {disputes?.length === 0 && <EmptyState testId="disputes-empty" icon={<GavelRounded />} text={t.empty} />}
          {disputes && disputes.length > 0 && (
            <Box component="ul" aria-label={t.title} data-testid="member-disputes" sx={{ listStyle: "none", m: 0, p: 0 }}>
              {disputes.map((dispute, index) => (
                <Box
                  component="li"
                  key={dispute.id}
                  data-testid="member-dispute"
                  data-reference={dispute.reference}
                  sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1, py: 1.5, borderTop: index ? 1 : 0, borderColor: "outlineVariant" }}
                >
                  <Stack sx={{ minWidth: 0 }}>
                    <Link href={ROUTES.DISPUTE(dispute.id)} sx={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", columnGap: 1, minHeight: 48, fontWeight: 600 }}>
                      <Amount cents={dispute.amountCents} />
                      <Box component="span" sx={{ fontWeight: 400, overflowWrap: "anywhere" }}>{dispute.transaction.text}</Box>
                    </Link>
                    <Typography variant="body2" color="textSecondary">
                      <span className="tabular">{dispute.reference}</span> · {t.submitted(formatEventTime(dispute.submittedAt))}
                    </Typography>
                  </Stack>
                  <StatusChip label={memberDisputeStatusNames[dispute.status]} tone={disputeStatusTones[dispute.status]} testId="member-dispute-status" />
                </Box>
              ))}
            </Box>
          )}
        </CardContent>
      </Card>
    </MemberPage>
  );
}
