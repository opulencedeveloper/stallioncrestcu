"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useRef, useState } from "react";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import LoadError from "@/components/shared/LoadError";
import StatusChip from "@/components/shared/StatusChip";
import TransferSummary from "@/components/transfers/TransferSummary";
import { DISPUTE_API } from "@/constants/disputes";
import { ROUTES } from "@/constants/routes";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { disputeReasonNames, disputeStatusTones, memberDisputeContent as t, memberDisputeStatusNames } from "@/resources/disputes";
import { DisputeIdProps, MemberDispute } from "@/types/dispute";
import { formatDate, formatEventTime } from "@/utils/date";
import { DisputeStatus } from "@/utils/enum";
import { formatCents } from "@/utils/money";

// One of the member's disputes (D76; design.md, Phase 6B): the steps with
// their times, the outcome in plain words, and "Withdraw dispute" while it
// is submitted. Never a staff note: the answer has none.
export default function DisputePage({ disputeId }: DisputeIdProps) {
  const { data, isMissing, error, load } = useAccountData<{ dispute: MemberDispute }>(DISPUTE_API.DETAIL(disputeId));
  const withdrawing = useHttp();
  const [isAsking, setIsAsking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // One key for the withdrawal: kept after a lost answer.
  const key = useRef(crypto.randomUUID());
  const isBusy = useRef(false);

  if (isMissing) return <NotFoundMessage />;
  const dispute = data?.dispute ?? null;

  const withdraw = async () => {
    if (isBusy.current) return;
    isBusy.current = true;
    try {
      await withdrawing.sendHttpRequest({
        requestConfig: { url: DISPUTE_API.WITHDRAW(disputeId), method: "POST", headers: { [IDEMPOTENCY_HEADER]: key.current }, body: {} },
        successRes: () => {
          setIsAsking(false);
          setNotice(t.withdrawn);
          load();
        },
        noAnswer: () => {
          withdrawing.setError(t.unknown);
          return false;
        },
        errorRes: ({ status }) => {
          if (status >= 500) {
            withdrawing.setError(t.unknown);
            return false;
          }
          // A clear no (it was acted on meanwhile): read it again.
          key.current = crypto.randomUUID();
          load();
        },
      });
    } finally {
      isBusy.current = false;
    }
  };

  const outcome = (() => {
    if (!dispute) return null;
    if (dispute.status === DisputeStatus.ResolvedMember) return t.outcomeMember(formatCents(dispute.amountCents));
    if (dispute.status === DisputeStatus.ResolvedBank) return t.outcomeBank(dispute.transaction.type, dispute.takenBackCents ? formatCents(dispute.takenBackCents) : null);
    if (dispute.status === DisputeStatus.Withdrawn) return t.outcomeWithdrawn;
    if (dispute.status === DisputeStatus.ProvisionalCredit) return t.provisional(formatCents(dispute.provisionalCents), dispute.transaction.type);
    return t.waiting;
  })();

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.DISPUTES} label={t.back} />
        {dispute && (
          <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
            <Typography variant="h1" sx={{ overflowWrap: "anywhere", minWidth: 0 }}>{t.title(dispute.reference)}</Typography>
            <StatusChip label={memberDisputeStatusNames[dispute.status]} tone={disputeStatusTones[dispute.status]} testId="member-dispute-status" />
          </Stack>
        )}
      </Stack>
      {error && !dispute && <LoadError message={error} onRetry={load} />}
      {!dispute && !error && <Skeleton variant="rounded" height={320} role="status" aria-label={t.loading} />}
      {dispute && (
        <Stack spacing={3} sx={{ maxWidth: 640 }}>
          {notice && <Alert severity="success" role="status" data-testid="member-dispute-notice">{notice}</Alert>}
          {dispute.status === DisputeStatus.ResolvedMember ? (
            <Alert severity="success" role="status" data-testid="member-dispute-outcome">{outcome}</Alert>
          ) : (
            <Alert severity="info" role="status" data-testid="member-dispute-outcome">{outcome}</Alert>
          )}
          <Box component="section" aria-labelledby="member-dispute-details">
            <Typography id="member-dispute-details" variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5 }}>{t.details}</Typography>
            <TransferSummary
              rows={[
                [t.rows.transaction, dispute.transaction.text],
                [t.rows.date, formatDate(dispute.transaction.date)],
                [t.rows.account, <span key="account" className="tabular">{`${accountNames[dispute.account.type]} ${dispute.account.maskedNumber}`}</span>],
                [t.rows.amount, <Amount key="amount" cents={dispute.amountCents} />],
                [t.rows.reason, disputeReasonNames[dispute.reason]],
                [t.rows.told, <span key="told" style={{ whiteSpace: "pre-wrap" }}>{dispute.description}</span>],
                [t.rows.provisional, dispute.provisionalCents > 0 && <Amount key="provisional" cents={dispute.provisionalCents} />],
              ]}
            />
          </Box>
          <Box component="section" aria-labelledby="member-dispute-steps">
            <Typography id="member-dispute-steps" variant="h2" sx={{ fontSize: "1.25rem", mb: 1.5 }}>{t.steps}</Typography>
            <Box component="ol" data-testid="member-dispute-steps" sx={{ m: 0, pl: 3, "& > li": { py: 0.75 } }}>
              {dispute.steps.map((step) => (
                <li key={`${step.action}-${step.at}`}>
                  {t.stepWords(step.action, formatCents(dispute.provisionalCents))} · {formatEventTime(step.at)}
                </li>
              ))}
            </Box>
          </Box>
          {dispute.canWithdraw && (
            <Button variant="outlined" color="error" onClick={() => setIsAsking(true)} sx={{ alignSelf: "flex-start" }} data-testid="member-dispute-withdraw">
              {t.withdraw}
            </Button>
          )}
        </Stack>
      )}
      <ConfirmDialog
        isOpen={isAsking && Boolean(dispute)}
        title={t.withdrawTitle}
        body={dispute ? t.withdrawBody(dispute.reference) : ""}
        error={withdrawing.error}
        keep={t.keep}
        confirm={t.withdraw}
        isLoading={withdrawing.isLoading}
        onClose={() => setIsAsking(false)}
        onConfirm={withdraw}
      />
    </MemberPage>
  );
}
