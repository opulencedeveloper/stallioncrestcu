"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { useLayoutEffect, useRef } from "react";
import RowsSkeleton from "@/components/accounts/RowsSkeleton";
import MemberPage from "@/components/dashboard/MemberPage";
import NotFoundMessage from "@/components/layout/NotFoundMessage";
import Amount from "@/components/shared/Amount";
import BackLink from "@/components/shared/BackLink";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import LoadError from "@/components/shared/LoadError";
import StatusChip from "@/components/transfers/StatusChip";
import TransferSummary from "@/components/transfers/TransferSummary";
import { ROUTES } from "@/constants/routes";
import { TRANSFER_API } from "@/constants/transfers";
import { useAccountData } from "@/hooks/useAccountData";
import { useAccounts } from "@/hooks/useAccounts";
import { useCancelTransfer } from "@/hooks/useCancelTransfer";
import { failureReasons, returnReasons, transferContent as t, transferKindNames } from "@/resources/external-transfers";
import { ExternalKind, Transfer } from "@/types/transfer";
import { formatDate } from "@/utils/date";
import { endsOf, isExternal, nextOf, stepsOf } from "@/utils/external-transfers";
import { formatCents } from "@/utils/money";

const subtitle = { fontSize: "1.375rem" };

// One transfer: what it is, the steps so far, and what comes next.
export default function TransferPage({ reference }: { reference: string }) {
  const { data: transfer, isMissing, error, load } = useAccountData<Transfer>(TRANSFER_API.DETAIL(reference));
  const { today, load: loadAccounts } = useAccounts();
  const cancel = useCancelTransfer(reference, () => {
    load();
    loadAccounts();
  });
  const notice = useRef<HTMLDivElement>(null);

  // The button that was pressed is gone: its answer takes the focus.
  useLayoutEffect(() => {
    if (cancel.notice) notice.current?.focus();
  }, [cancel.notice]);

  if (isMissing) return <NotFoundMessage />;

  const external = transfer && isExternal(transfer) ? transfer : null;
  const direction = transfer?.kind as ExternalKind;
  const { returnCode, failure, canCancel } = external?.external ?? {};
  const next = external ? nextOf(external, today) : [];
  const ends = transfer && endsOf(transfer);

  return (
    <MemberPage>
      <Stack spacing={1}>
        <BackLink href={ROUTES.TRANSFERS} label={t.all} />
        {error && <LoadError message={error} onRetry={load} />}
        {!transfer && !error && <RowsSkeleton label={t.loading} />}
        {transfer && (
          <Stack direction="row" useFlexGap sx={{ alignItems: "center", flexWrap: "wrap", gap: 1 }}>
            <Typography variant="h1">{t.title}</Typography>
            <StatusChip status={transfer.status} />
          </Stack>
        )}
      </Stack>
      {cancel.notice && (
        <Alert ref={notice} tabIndex={-1} severity={cancel.notice.isError ? "error" : "success"} role={cancel.notice.isError ? "alert" : "status"} data-testid="cancel-notice">
          {cancel.notice.text}
        </Alert>
      )}
      {transfer && ends && (
        <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" }, alignItems: "start" }}>
          <Stack spacing={2}>
            {returnCode && <Alert severity="warning" role="note" data-testid="transfer-reason">{t.why.returned(returnReasons[direction][returnCode] ?? "")}</Alert>}
            {failure && <Alert severity="warning" role="note" data-testid="transfer-reason">{t.why.failed(failureReasons[failure])}</Alert>}
            <TransferSummary
              rows={[
                [t.rows.kind, transferKindNames[transfer.kind]],
                [t.rows.from, ends.from],
                [t.rows.to, ends.to],
                [t.rows.amount, <Amount key="amount" cents={transfer.amountCents} />],
                [t.rows.fromSavings, transfer.overdraftCents > 0 && <Amount key="savings" cents={transfer.overdraftCents} />],
                [t.rows.note, transfer.note],
                [external ? t.rows.submitted : t.rows.date, formatDate(transfer.effectiveDate)],
                [t.rows.reference, <span key="reference" data-testid="transfer-reference" className="tabular">{transfer.reference}</span>],
              ]}
            />
          </Stack>
          {external && (
            <Card>
              <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
                <Stack spacing={2}>
                  <Typography variant="h2" sx={subtitle}>{t.stepsTitle}</Typography>
                  <Box component="ol" data-testid="transfer-steps" sx={{ m: 0, pl: 2.5 }}>
                    {stepsOf(external).map(({ key, date, text }) => (
                      <Box component="li" key={key} data-step={key} sx={{ py: 0.5 }}>
                        <Typography component="span" sx={{ fontWeight: 600 }}>{formatDate(date)}</Typography>
                        <Typography>{text}</Typography>
                      </Box>
                    ))}
                  </Box>
                  {next.length > 0 && (
                    <div data-testid="transfer-next">
                      <Typography variant="h2" sx={{ ...subtitle, mb: 1 }}>{t.nextTitle}</Typography>
                      {next.map((line) => <Typography key={line}>{line}</Typography>)}
                    </div>
                  )}
                  {canCancel && (
                    <Button variant="outlined" color="error" onClick={cancel.open} sx={{ alignSelf: { xs: "stretch", sm: "flex-start" } }}>
                      {t.cancel}
                    </Button>
                  )}
                </Stack>
              </CardContent>
            </Card>
          )}
        </Box>
      )}
      {external && (
        <ConfirmDialog
          isOpen={cancel.isOpen}
          title={t.cancelTitle}
          body={t.cancelBody[direction](formatCents(external.amountCents))}
          warning={cancel.isUnknown ? t.unknown : null}
          error={cancel.error}
          keep={t.keep}
          confirm={cancel.isLoading ? t.cancelling : cancel.isUnknown ? t.tryAgain : t.confirm}
          isLoading={cancel.isLoading}
          onClose={cancel.close}
          onConfirm={cancel.confirm}
        />
      )}
    </MemberPage>
  );
}
