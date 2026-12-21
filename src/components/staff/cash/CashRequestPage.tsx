"use client";

import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Skeleton from "@mui/material/Skeleton";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useCallback, useEffect, useState } from "react";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import StatusChip from "@/components/shared/StatusChip";
import TransferSummary from "@/components/transfers/TransferSummary";
import { STAFF_CASH_API } from "@/components/staff/cash/api";
import StaffActionDialog from "@/components/staff/members/StaffActionDialog";
import StaffNotFound from "@/components/staff/members/StaffNotFound";
import { Rows, Section } from "@/components/staff/members/StaffSection";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { accountNames } from "@/resources/accounts";
import { cashDirectionNames, cashRejectReasonNames, cashRequestContent as t, cashStatusNames, cashStatusTones } from "@/resources/cash";
import { CashRequestDetails, CashRequestIdProps } from "@/types/cash";
import { formatEventTime } from "@/utils/date";
import { CashDirection, CashStatus, StaffRole } from "@/utils/enum";
import { formatCents } from "@/utils/money";

type Action = "approve" | "reject" | "cancel";

// One cash request (D107, D110; design.md §16): the details, what it does
// to the account, the steps, and the controls this staff member may use:
// Approve and Reject for a Manager who didn't ask for it, Cancel for the
// one who did; no approve control on one's own.
export default function CashRequestPage({ requestId }: CashRequestIdProps) {
  const { error, errorStatus, sendHttpRequest } = useHttp();
  const [details, setDetails] = useState<CashRequestDetails | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url: STAFF_CASH_API.DETAIL(requestId), method: "GET" },
        successRes: (res) => setDetails(res.data.data as CashRequestDetails),
        errorRes: ({ status }) => {
          if (status !== 404) return;
          setIsMissing(true);
          return false;
        },
      }),
    [requestId, sendHttpRequest],
  );

  useEffect(() => {
    load();
  }, [load]);

  if (isMissing) return <StaffNotFound />;
  const request = details?.request;
  const account = request ? `${accountNames[request.account.type]} ${request.account.masked}` : "";
  const what = request ? t.what(formatCents(request.amountCents), request.direction, `${accountNames[request.account.type].toLowerCase()} ${request.account.masked}`) : "";

  const finish = (message: string) => {
    setAction(null);
    setNotice(message);
    load();
  };

  const steps = request
    ? [
        t.stepRequested(request.requestedBy, formatEventTime(request.requestedAt)),
        request.status === CashStatus.Posted && request.decidedAt && (request.approvedBy ? t.stepApproved(request.approvedBy, formatEventTime(request.decidedAt)) : t.stepPosted(formatEventTime(request.decidedAt))),
        request.status === CashStatus.Rejected && request.decidedAt && t.stepRejected(request.rejectedBy ?? "Staff", formatEventTime(request.decidedAt)),
        request.status === CashStatus.Cancelled && request.decidedAt && t.stepCancelled(formatEventTime(request.decidedAt)),
      ].filter((step): step is string => Boolean(step))
    : [];

  const dialog = (() => {
    if (!request || !action) return null;
    if (action === "approve") return { title: t.approveTitle, body: t.approveBody(what), confirm: t.approve, reasons: null, noteLabel: t.approveNote, noteHelp: t.approveNoteHelp, url: STAFF_CASH_API.APPROVE(request.id) };
    if (action === "reject") return { title: t.rejectTitle, body: t.rejectBody(what), confirm: t.reject, reasons: cashRejectReasonNames, noteLabel: t.rejectNote, url: STAFF_CASH_API.REJECT(request.id) };
    return { title: t.cancelTitle, body: t.cancelBody(what), confirm: t.cancelRequest, reasons: null, noteLabel: t.rejectNote, url: STAFF_CASH_API.CANCEL(request.id), withNote: false };
  })();

  const waitingWords = request && (request.isMine ? (request.requestedByRole === StaffRole.ComplianceAdmin ? t.ownManager : t.ownTeller) : t.waiting);

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          {errorStatus !== 403 && <BackLink href={ROUTES.STAFF_CASH} label={t.back} />}
          {error && !details && <StaffLoadError message={error} status={errorStatus} onRetry={load} />}
          {!details && !error && (
            <Stack spacing={2} role="status" aria-label={t.loading} aria-busy="true">
              <Skeleton variant="text" sx={{ fontSize: "2rem", maxWidth: 320 }} />
              <Skeleton variant="rounded" height={240} />
            </Stack>
          )}
          {details && request && (
            <>
              <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                <Typography variant="h1">{t.title}</Typography>
                <StatusChip label={cashStatusNames[request.status]} tone={cashStatusTones[request.status]} testId="cash-status" />
              </Stack>
              {request.status === CashStatus.Pending && (
                <Stack spacing={2}>
                  <Typography data-testid="cash-request-waiting">{waitingWords}</Typography>
                  {(request.canApprove || request.canCancel) && (
                    <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }} data-testid="cash-actions">
                      {request.canApprove && <Button variant="contained" onClick={() => setAction("approve")} data-testid="cash-approve">{t.approve}</Button>}
                      {request.canApprove && <Button variant="outlined" color="error" onClick={() => setAction("reject")} data-testid="cash-reject">{t.reject}</Button>}
                      {request.canCancel && <Button variant="outlined" onClick={() => setAction("cancel")} data-testid="cash-cancel">{t.cancelRequest}</Button>}
                    </Stack>
                  )}
                </Stack>
              )}
              <Box sx={{ display: "grid", gap: 3, alignItems: "start", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1fr)" } }}>
                <Section id="cash-details" title={t.details}>
                  <TransferSummary
                    rows={[
                      [t.rows.member, <span key="member" data-testid="cash-request-member">{request.member.name}</span>],
                      [t.rows.account, <span key="account" className="tabular">{account}</span>],
                      [t.rows.direction, cashDirectionNames[request.direction]],
                      [t.rows.amount, <Box component="span" key="amount" data-testid="cash-request-amount" sx={{ whiteSpace: "nowrap" }}><Amount cents={request.amountCents} /></Box>],
                      [t.rows.requestedBy, `${request.requestedBy} · ${formatEventTime(request.requestedAt)}`],
                      [t.rows.idCheck, request.direction === CashDirection.Withdrawal && request.idChecked ? t.yes : null],
                      [t.rows.note, request.note],
                      [t.rows.reference, request.reference && <span key="reference" className="tabular" data-testid="cash-request-reference">{request.reference}</span>],
                      [t.rows.approvedBy, request.approvedBy],
                      [t.rows.approvalNote, request.approvalNote],
                      [t.rows.rejectedBy, request.rejectedBy],
                      [t.rows.rejectReason, request.rejectReason && cashRejectReasonNames[request.rejectReason]],
                      [t.rows.rejectNote, request.rejectNote],
                    ]}
                  />
                </Section>
                <Stack spacing={3} sx={{ minWidth: 0 }}>
                  <Section id="cash-effect" title={request.status === CashStatus.Posted ? t.effectPosted : t.effect}>
                    <Typography data-testid="cash-effect" sx={{ overflowWrap: "anywhere" }}>
                      {account}: {t.effectLine(formatCents(details.effect.availableBeforeCents), formatCents(details.effect.availableAfterCents))}
                    </Typography>
                  </Section>
                  <Section id="cash-steps" title={t.steps}>
                    <Rows label={t.steps} testId="cash-steps">
                      {steps.map((step) => (
                        <li key={step}>{step}</li>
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
          testId={`cash-${action}-dialog`}
          {...dialog}
          onDone={(message) => finish(message || (action === "approve" ? t.approved : action === "reject" ? t.rejected : t.cancelled))}
          onClose={() => setAction(null)}
        />
      )}
      <Snackbar open={Boolean(notice)} autoHideDuration={6000} onClose={() => setNotice(null)} message={notice} data-testid="cash-notice" sx={{ bottom: { xs: 56, sm: 64 } }} />
    </Box>
  );
}
