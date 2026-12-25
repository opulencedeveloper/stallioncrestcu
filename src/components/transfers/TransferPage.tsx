"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Stack from "@mui/material/Stack";
import Link from "@mui/material/Link";
import Typography from "@mui/material/Typography";
import { useRef } from "react";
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
import { useFocusAfterDialog } from "@/hooks/useFocusAfterDialog";
import { failureReasons, returnReasons, transferContent as t, transferKindNames } from "@/resources/external-transfers";
import { internationalContent as abroad } from "@/resources/international";
import { SteppedKind, Transfer } from "@/types/transfer";
import { formatDate } from "@/utils/date";
import { TransferKind } from "@/utils/enum";
import { endsOf, isExternal, nextOf, stepsOf } from "@/utils/external-transfers";
import { formatForeign } from "@/utils/international";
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
  useFocusAfterDialog(notice, cancel.notice);

  if (isMissing) return <NotFoundMessage />;

  const external = transfer && isExternal(transfer) ? transfer : null;
  const direction = transfer?.kind as SteppedKind;
  const isPayment = transfer?.kind === TransferKind.BillPay;
  const made = transfer?.schedule ?? null;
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
            <Typography variant="h1">{isPayment ? t.paymentTitle : t.title}</Typography>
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
                [abroad.rows.country, transfer.foreign?.countryName],
                [abroad.rows.swift, transfer.foreign?.swift],
                [abroad.rows.rate, transfer.foreign && abroad.rate(transfer.foreign.currency, transfer.foreign.rate)],
                [abroad.rows.recipientGets, transfer.foreign && formatForeign(transfer.foreign.recipientAmountMinor, transfer.foreign.currency)],
                [t.rows.note, transfer.note],
                [external ? t.rows.submitted : t.rows.date, formatDate(transfer.effectiveDate)],
                [t.delivered, isPayment && external && formatDate(external.external.settlesOn)],
                [
                  t.madeBy,
                  made &&
                    (made.id ? (
                      <Link key="schedule" href={ROUTES.SCHEDULE(made.id)} data-testid="made-by-schedule" sx={{ display: "inline-flex", alignItems: "center", minHeight: 48 }}>
                        {t.viewSchedule(made.date)}
                      </Link>
                    ) : (
                      t.scheduleGone(made.date)
                    )),
                ],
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
                      {isPayment ? t.cancelPayment : t.cancel}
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
          title={isPayment ? t.cancelPaymentTitle : t.cancelTitle}
          body={t.cancelBody[direction](formatCents(external.amountCents))}
          warning={cancel.isUnknown ? t.unknown : null}
          error={cancel.error}
          keep={t.keep}
          confirm={cancel.isLoading ? t.cancelling : cancel.isUnknown ? t.tryAgain : isPayment ? t.cancelPayment : t.confirm}
          isLoading={cancel.isLoading}
          onClose={cancel.close}
          onConfirm={cancel.confirm}
        />
      )}
    </MemberPage>
  );
}
