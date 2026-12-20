"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Link from "@mui/material/Link";
import Skeleton from "@mui/material/Skeleton";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useState } from "react";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import StatusChip from "@/components/shared/StatusChip";
import TransferSummary from "@/components/transfers/TransferSummary";
import { STAFF_DISPUTE_API } from "@/components/staff/disputes/api";
import StaffActionDialog from "@/components/staff/members/StaffActionDialog";
import StaffNotFound from "@/components/staff/members/StaffNotFound";
import { Rows, Section } from "@/components/staff/members/StaffSection";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { accountNames, transactionTypeNames } from "@/resources/accounts";
import {
  disputeReasonNames,
  disputeStatusTones,
  provisionalCreditReasonNames,
  resolveForCreditUnionReasonNames,
  resolveForMemberReasonNames,
  staffDisputeContent as t,
  staffDisputeStatusNames,
} from "@/resources/disputes";
import { staffMemberContent } from "@/resources/staff-members";
import { DisputeIdProps, StaffDispute } from "@/types/dispute";
import { formatDate, formatEventTime } from "@/utils/date";
import { DisputeOutcome, DisputeStatus, TransactionDirection } from "@/utils/enum";
import { formatCents } from "@/utils/money";

type Action = "credit" | "member" | "bank";

// A staff step's reason in words, whichever action it was.
const REASON_WORDS: Record<string, string> = { ...provisionalCreditReasonNames, ...resolveForMemberReasonNames, ...resolveForCreditUnionReasonNames };

const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

// One dispute (D77; design.md, Phase 6B): the transaction with its entries,
// the member, the member's reason and words, the history, and the actions
// its state allows, each with a reason, a note and a dialog that says
// exactly what happens. No amount is typed: the amount is the member's.
export default function StaffDisputePage({ disputeId }: DisputeIdProps) {
  const { error, errorStatus, sendHttpRequest } = useHttp();
  const [dispute, setDispute] = useState<StaffDispute | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url: STAFF_DISPUTE_API.DETAIL(disputeId), method: "GET" },
        successRes: (res) => setDispute((res.data.data as { dispute: StaffDispute }).dispute),
        errorRes: ({ status }) => {
          if (status !== 404) return;
          setIsMissing(true);
          return false;
        },
      }),
    [disputeId, sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (isMissing) return <StaffNotFound />;

  const account = dispute?.account ? `${lower(accountNames[dispute.account.type])} ${dispute.account.maskedNumber}` : "";
  const amount = dispute ? formatCents(dispute.amountCents) : "";
  const hasCredit = (dispute?.provisionalCents ?? 0) > 0;

  const dialog = (() => {
    if (!dispute || !action) return null;
    if (action === "credit") {
      return { title: t.credit, body: t.creditBody(amount, account), confirm: t.credit, reasons: provisionalCreditReasonNames, url: STAFF_DISPUTE_API.CREDIT(dispute.id) };
    }
    if (action === "member") {
      return {
        title: t.forMember,
        body: hasCredit ? t.forMemberWithCredit(formatCents(dispute.provisionalCents)) : t.forMemberNoCredit(amount, account),
        confirm: t.forMember,
        reasons: resolveForMemberReasonNames,
        url: STAFF_DISPUTE_API.RESOLVE(dispute.id),
        fields: { outcome: DisputeOutcome.Member },
      };
    }
    // What can come back now: the available balance, never below zero.
    const back = Math.min(dispute.account?.availableCents ?? 0, dispute.provisionalCents);
    const short = dispute.provisionalCents - back;
    return {
      title: t.forBank,
      body: hasCredit ? t.forBankWithCredit(formatCents(dispute.provisionalCents), account, formatCents(back), short > 0 ? formatCents(short) : null) : t.forBankNoCredit,
      confirm: t.forBank,
      reasons: resolveForCreditUnionReasonNames,
      url: STAFF_DISPUTE_API.RESOLVE(dispute.id),
      fields: { outcome: DisputeOutcome.CreditUnion },
    };
  })();

  const resolvedBy = dispute?.history.find((step) => step.action === (dispute.status as string));

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          {errorStatus !== 403 && <BackLink href={ROUTES.STAFF_DISPUTES} label={t.back} />}
          {error && !dispute && <StaffLoadError message={error} status={errorStatus} onRetry={load} />}
          {!dispute && !error && (
            <Stack spacing={2} role="status" aria-label={t.loading} aria-busy="true">
              <Skeleton variant="text" sx={{ fontSize: "2rem", maxWidth: 320 }} />
              <Skeleton variant="rounded" height={240} />
            </Stack>
          )}
          {dispute && (
            <>
              <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                <Typography variant="h1" sx={{ overflowWrap: "anywhere", minWidth: 0 }}>{t.title(dispute.reference)}</Typography>
                <StatusChip label={staffDisputeStatusNames[dispute.status]} tone={disputeStatusTones[dispute.status]} testId="dispute-status" />
              </Stack>
              {resolvedBy && (dispute.status === DisputeStatus.ResolvedMember || dispute.status === DisputeStatus.ResolvedBank) && (
                <Alert severity="info" role="status" data-testid="dispute-outcome">
                  {dispute.status === DisputeStatus.ResolvedMember ? t.resolvedMember(resolvedBy.by, formatEventTime(resolvedBy.at)) : t.resolvedBank(resolvedBy.by, formatEventTime(resolvedBy.at))}
                  {(dispute.shortfallCents ?? 0) > 0 && (
                    <Box component="span" data-testid="dispute-shortfall" sx={{ display: "block", mt: 0.5, fontWeight: 600 }}>
                      {t.rows.shortfall} {formatCents(dispute.shortfallCents!)}
                    </Box>
                  )}
                </Alert>
              )}
              {dispute.status === DisputeStatus.Withdrawn && resolvedBy && <Alert severity="info" role="status">{t.withdrawn(formatEventTime(resolvedBy.at))}</Alert>}
              {dispute.account && !dispute.account.open && dispute.canResolve && <Alert severity="warning" role="status">{t.notOpen}</Alert>}
              {(dispute.canCredit || dispute.canResolve) && (
                <Box component="section" aria-labelledby="dispute-actions-title">
                  <Typography id="dispute-actions-title" variant="h2" sx={{ fontSize: "1.25rem", mb: 1 }}>{t.actions}</Typography>
                  <Typography color="textSecondary" sx={{ mb: 1.5 }}>{t.told}</Typography>
                  <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }} data-testid="dispute-actions">
                    {dispute.canCredit && <Button variant="contained" onClick={() => setAction("credit")} data-testid="dispute-credit">{t.credit}</Button>}
                    {dispute.canResolve && <Button variant="outlined" onClick={() => setAction("member")} data-testid="dispute-for-member">{t.forMember}</Button>}
                    {dispute.canResolve && <Button variant="outlined" color="error" onClick={() => setAction("bank")} data-testid="dispute-for-bank">{t.forBank}</Button>}
                  </Stack>
                </Box>
              )}
              <Box sx={{ display: "grid", gap: 3, alignItems: "start", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1fr)" } }}>
                <Section id="dispute-transaction" title={t.transaction}>
                  <TransferSummary
                    rows={[
                      [t.rows.transaction, <span key="reference" className="tabular">{dispute.transaction.reference}</span>],
                      [t.rows.date, formatDate(dispute.transaction.date)],
                      [t.rows.type, transactionTypeNames[dispute.type]],
                      [t.rows.entry, <Amount key="entry" cents={dispute.entryAmountCents} />],
                      [t.rows.disputed, <Amount key="amount" cents={dispute.amountCents} />],
                      [t.rows.account, dispute.account && <span key="account" className="tabular">{`${accountNames[dispute.account.type]} ${dispute.account.maskedNumber}`}</span>],
                      [t.rows.available, dispute.account && dispute.canResolve && <Amount key="available" cents={dispute.account.availableCents} />],
                      [t.rows.provisional, hasCredit && <Amount key="provisional" cents={dispute.provisionalCents} />],
                      [t.rows.takenBack, dispute.takenBackCents !== null && <Amount key="back" cents={dispute.takenBackCents} />],
                      [t.rows.shortfall, (dispute.shortfallCents ?? 0) > 0 && <Amount key="short" cents={dispute.shortfallCents!} />],
                    ]}
                  />
                  <Typography variant="h3" sx={{ fontSize: "1rem", fontWeight: 600, mt: 2, mb: 1 }}>{t.entries}</Typography>
                  <Rows label={t.entries} testId="dispute-entries">
                    {dispute.entries.map((entry, index) => (
                      <Stack component="li" key={`${entry.account}-${index}`} direction="row" useFlexGap sx={{ justifyContent: "space-between", flexWrap: "wrap", columnGap: 2 }}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography className="tabular" sx={{ overflowWrap: "anywhere" }}>{entry.account}</Typography>
                          <Typography variant="body2" color="textSecondary">{t.sides[entry.side]}</Typography>
                        </Box>
                        <Typography component="div" sx={{ fontWeight: 600 }}>
                          <Amount cents={entry.amountCents} direction={entry.side === "credit" ? TransactionDirection.Credit : TransactionDirection.Debit} />
                        </Typography>
                      </Stack>
                    ))}
                  </Rows>
                </Section>
                <Stack spacing={3}>
                  <Section id="dispute-member" title={t.member}>
                    {dispute.member && (
                      <Typography sx={{ overflowWrap: "anywhere" }}>
                        {dispute.member.name} · {staffMemberContent.memberNumber} <span className="tabular">{dispute.member.memberNumber}</span>
                      </Typography>
                    )}
                    {dispute.memberId && (
                      <Link href={ROUTES.STAFF_MEMBER(dispute.memberId)} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48 }} data-testid="dispute-member-link">
                        {t.memberLink}
                      </Link>
                    )}
                    <TransferSummary
                      rows={[
                        [t.rows.reason, disputeReasonNames[dispute.reason]],
                        [t.rows.told, <span key="told" data-testid="dispute-description" style={{ whiteSpace: "pre-wrap" }}>{dispute.description}</span>],
                      ]}
                    />
                  </Section>
                  <Section id="dispute-history" title={t.history}>
                    <Rows label={t.history} testId="dispute-history">
                      {dispute.history.map((step) => (
                        <li key={`${step.action}-${step.at}`}>
                          <Typography>{t.step(t.stepWords[step.action], step.by, formatEventTime(step.at))}</Typography>
                          {step.reason && <Typography variant="body2" color="textSecondary">{REASON_WORDS[step.reason] ?? step.reason}</Typography>}
                          {step.note && <Typography variant="body2" color="textSecondary" sx={{ whiteSpace: "pre-wrap" }}>{step.note}</Typography>}
                        </li>
                      ))}
                    </Rows>
                  </Section>
                </Stack>
              </Box>
            </>
          )}
        </Stack>
      </Container>
      {dialog && (
        <StaffActionDialog
          key={action}
          isOpen
          testId={`dispute-${action}-dialog`}
          {...dialog}
          noteLabel={t.noteLabel}
          onDone={(message) => {
            setAction(null);
            setNotice(message || t.done);
            load();
          }}
          onClose={() => setAction(null)}
        />
      )}
      <Snackbar open={Boolean(notice)} autoHideDuration={6000} onClose={() => setNotice(null)} message={notice} data-testid="dispute-notice" sx={{ bottom: { xs: 56, sm: 64 } }} />
    </Box>
  );
}
