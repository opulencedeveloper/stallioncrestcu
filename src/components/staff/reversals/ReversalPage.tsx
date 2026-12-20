"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Container from "@mui/material/Container";
import Skeleton from "@mui/material/Skeleton";
import Snackbar from "@mui/material/Snackbar";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import StatusChip from "@/components/shared/StatusChip";
import TransferSummary from "@/components/transfers/TransferSummary";
import StaffActionDialog from "@/components/staff/members/StaffActionDialog";
import StaffNotFound from "@/components/staff/members/StaffNotFound";
import { Rows, Section } from "@/components/staff/members/StaffSection";
import { EntryList, effectLines } from "@/components/staff/reversals/JournalEntries";
import { DONE_PARAM, STAFF_REVERSAL_API } from "@/components/staff/reversals/api";
import StaffLoadError from "@/components/staff/StaffLoadError";
import { ROUTES } from "@/constants/routes";
import { useHttp } from "@/hooks/useHttp";
import { transactionTypeNames } from "@/resources/accounts";
import { reversalContent as t, reversalReasonNames, reversalRejectReasonNames, reversalStatusNames, reversalStatusTones } from "@/resources/reversals";
import { ReversalIdProps, ReversalRequestDetails } from "@/types/reversal";
import { formatDate, formatEventTime } from "@/utils/date";
import { ReversalStatus } from "@/utils/enum";

type Action = "approve" | "reject" | "cancel";

// One reversal request (D75; design.md, Phase 6B): the request, the
// journal's entries, what the reversal does, the steps, and the controls
// this staff member may use: Approve and Reject for a compliance admin who
// isn't the requester, Cancel for the requester; nothing else.
export default function ReversalPage({ requestId }: ReversalIdProps) {
  const done = useSearchParams().get(DONE_PARAM);
  const { error, errorStatus, sendHttpRequest } = useHttp();
  const [details, setDetails] = useState<ReversalRequestDetails | null>(null);
  const [isMissing, setIsMissing] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    () =>
      sendHttpRequest({
        requestConfig: { url: STAFF_REVERSAL_API.DETAIL(requestId), method: "GET" },
        successRes: (res) => setDetails(res.data.data as ReversalRequestDetails),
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

  const finish = (message: string) => {
    setAction(null);
    setNotice(message);
    load();
  };

  const steps = request
    ? [
        t.stepRequested(request.requestedBy, formatEventTime(request.requestedAt)),
        request.status === ReversalStatus.Posted && request.decidedAt && (request.approvedBy ? t.stepApproved(request.approvedBy, formatEventTime(request.decidedAt)) : t.stepPosted(formatEventTime(request.decidedAt))),
        request.status === ReversalStatus.Rejected && request.decidedAt && t.stepRejected(request.rejectedBy ?? "Staff", formatEventTime(request.decidedAt)),
        request.status === ReversalStatus.Cancelled && request.decidedAt && t.stepCancelled(formatEventTime(request.decidedAt)),
      ].filter((step): step is string => Boolean(step))
    : [];

  const dialog = (() => {
    if (!request || !details || !action) return null;
    const lines = effectLines(details.effect);
    if (action === "approve") return { title: t.approveTitle, body: t.approveBody(request.journal.reference), lines, confirm: t.approve, reasons: null, noteLabel: t.approveNote, noteHelp: t.approveNoteHelp, url: STAFF_REVERSAL_API.APPROVE(request.id) };
    if (action === "reject") return { title: t.rejectTitle, body: t.rejectBody(request.journal.reference), confirm: t.reject, reasons: reversalRejectReasonNames, noteLabel: t.rejectNote, url: STAFF_REVERSAL_API.REJECT(request.id) };
    return { title: t.cancelTitle, body: t.cancelBody(request.journal.reference), confirm: t.cancelRequest, reasons: null, noteLabel: t.rejectNote, url: STAFF_REVERSAL_API.CANCEL(request.id), withNote: false };
  })();

  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ py: { xs: 3, md: 5 } }}>
      <Container maxWidth="lg">
        <Stack spacing={3}>
          {errorStatus !== 403 && <BackLink href={ROUTES.STAFF_REVERSALS} label={t.back} />}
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
                <StatusChip label={reversalStatusNames[request.status]} tone={reversalStatusTones[request.status]} testId="reversal-status" />
              </Stack>
              {done === "posted" && request.status === ReversalStatus.Posted && <Alert severity="success" role="status" data-testid="reversal-done">{t.donePosted}</Alert>}
              {done === "pending" && request.status === ReversalStatus.Pending && <Alert severity="info" role="status" data-testid="reversal-done">{t.donePending}</Alert>}
              {request.status === ReversalStatus.Pending && (
                <Stack spacing={2}>
                  <Typography data-testid="reversal-waiting">{request.canCancel ? t.ownRequest : t.waiting}</Typography>
                  {(request.canApprove || request.canCancel) && (
                    <Stack direction="row" useFlexGap sx={{ flexWrap: "wrap", gap: 1 }} data-testid="reversal-actions">
                      {request.canApprove && <Button variant="contained" onClick={() => setAction("approve")} data-testid="reversal-approve">{t.approve}</Button>}
                      {request.canApprove && <Button variant="outlined" color="error" onClick={() => setAction("reject")} data-testid="reversal-reject">{t.reject}</Button>}
                      {request.canCancel && <Button variant="outlined" onClick={() => setAction("cancel")} data-testid="reversal-cancel">{t.cancelRequest}</Button>}
                    </Stack>
                  )}
                </Stack>
              )}
              <Box sx={{ display: "grid", gap: 3, alignItems: "start", gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1fr)" } }}>
                <Section id="reversal-request" title={t.request}>
                  <TransferSummary
                    rows={[
                      [t.rows.reference, <span key="reference" className="tabular" data-testid="reversal-reference">{details.journal.reference}</span>],
                      [t.rows.date, formatDate(details.journal.effectiveDate)],
                      [t.rows.type, transactionTypeNames[details.journal.type]],
                      [t.rows.total, <Amount key="total" cents={details.journal.totalCents} />],
                      [t.rows.reason, reversalReasonNames[request.reason]],
                      [t.rows.note, request.note],
                      [t.rows.requestedBy, `${request.requestedBy} · ${formatEventTime(request.requestedAt)}`],
                      [t.rows.members, request.members.join(", ")],
                      [t.rows.approvedBy, request.approvedBy],
                      [t.rows.approvalNote, request.approvalNote],
                      [t.rows.rejectedBy, request.rejectedBy],
                      [t.rows.rejectReason, request.rejectReason && reversalRejectReasonNames[request.rejectReason]],
                      [t.rows.rejectNote, request.rejectNote],
                      [t.rows.reversal, request.reversalReference && <span key="reversal" className="tabular" data-testid="reversal-of">{request.reversalReference}</span>],
                    ]}
                  />
                </Section>
                <Section id="reversal-steps" title={t.steps}>
                  <Rows label={t.steps} testId="reversal-steps">
                    {steps.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </Rows>
                </Section>
                <Section id="reversal-entries" title={t.entries}>
                  <EntryList entries={details.entries} label={t.entries} testId="reversal-entries" />
                </Section>
                {request.status !== ReversalStatus.Posted && (
                  <Section id="reversal-effect" title={t.effect}>
                    <EntryList entries={details.effect} label={t.effect} testId="reversal-effect" />
                  </Section>
                )}
              </Box>
            </>
          )}
        </Stack>
      </Container>
      {dialog && (
        <StaffActionDialog
          key={action}
          isOpen
          testId={`reversal-${action}-dialog`}
          {...dialog}
          onDone={(message) => finish(message || (action === "approve" ? t.approved : action === "reject" ? t.rejected : t.cancelled))}
          onClose={() => setAction(null)}
        />
      )}
      <Snackbar open={Boolean(notice)} autoHideDuration={6000} onClose={() => setNotice(null)} message={notice} data-testid="reversal-notice" sx={{ bottom: { xs: 56, sm: 64 } }} />
    </Box>
  );
}
