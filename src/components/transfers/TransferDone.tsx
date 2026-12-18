import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Amount from "@/components/shared/Amount";
import ExternalTiming from "@/components/transfers/ExternalTiming";
import TransferSummary from "@/components/transfers/TransferSummary";
import { ROUTES } from "@/constants/routes";
import { externalContent } from "@/resources/external-transfers";
import { billPayContent } from "@/resources/payees";
import { moveMoneyContent as t } from "@/resources/transfers";
import { ExternalKind, SteppedKind, TransferDoneProps } from "@/types/transfer";
import { formatDate } from "@/utils/date";
import { TransferKind } from "@/utils/enum";
import { endsOf, externalDates, isExternal } from "@/utils/external-transfers";

// Every figure here is the server's answer, not what the review showed.
export default function TransferDone({ heading, transfer, reviewedOverdraftCents, reviewedBusinessDate }: TransferDoneProps) {
  const { kind, amountCents, overdraftCents, note, effectiveDate, reference } = transfer;
  const external = isExternal(transfer) ? transfer.external : null;
  const direction = kind as SteppedKind;
  const isPayment = kind === TransferKind.BillPay;
  const ends = endsOf(transfer);
  const here = transfer.from ?? transfer.to!;
  return (
    <Stack spacing={3} sx={{ maxWidth: 560 }}>
      {heading}
      <Alert severity="success" role="status" data-testid="transfer-done">{isPayment ? billPayContent.doneBody : external ? externalContent.doneBody[direction as ExternalKind] : t.doneBody}</Alert>
      <TransferSummary
        rows={[
          [t.rows.from, ends.from],
          [t.rows.to, ends.to],
          [t.rows.amount, <Amount key="amount" cents={amountCents} />],
          [t.rows.fromSavings, overdraftCents > 0 && <Amount key="savings" cents={overdraftCents} />],
          [t.rows.note, note],
          [external ? externalContent.rows.submitted : t.rows.date, formatDate(effectiveDate)],
          ...(external ? externalDates(direction, external) : []),
          [t.rows.reference, <span key="reference" data-testid="transfer-reference" className="tabular">{reference}</span>],
        ]}
      />
      {external && <ExternalTiming direction={direction} dates={external} />}
      {external && external.businessDate !== reviewedBusinessDate && <Alert severity="info" role="status" data-testid="dates-changed">{externalContent.datesChanged}</Alert>}
      {overdraftCents !== reviewedOverdraftCents && <Alert severity="info" role="status" data-testid="overdraft-changed">{t.overdraftChanged}</Alert>}
      <Stack direction={{ xs: "column", sm: "row" }} useFlexGap spacing={2} sx={{ flexWrap: "wrap" }}>
        {external && <Button variant="contained" size="large" href={ROUTES.TRANSFER(reference)}>{externalContent.viewTransfer}</Button>}
        <Button variant={external ? "outlined" : "contained"} size="large" href={ROUTES.ACCOUNT(here.id)}>{t.toAccount}</Button>
        <Button variant="outlined" size="large" href={ROUTES.MOVE_MONEY}>{t.another}</Button>
      </Stack>
    </Stack>
  );
}
