import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Amount from "@/components/shared/Amount";
import TransferSummary from "@/components/transfers/TransferSummary";
import { ROUTES } from "@/constants/routes";
import { accountNames } from "@/resources/accounts";
import { moveMoneyContent as t } from "@/resources/transfers";
import { TransferDoneProps } from "@/types/transfer";
import { formatDate } from "@/utils/date";

// Every figure here is the server's answer, not what the review showed.
export default function TransferDone({ heading, transfer, reviewedOverdraftCents }: TransferDoneProps) {
  const { from, to, recipientName, amountCents, overdraftCents, note, effectiveDate, reference } = transfer;
  return (
    <Stack spacing={3} sx={{ maxWidth: 560 }}>
      {heading}
      <Alert severity="success" role="status" data-testid="transfer-done">{t.doneBody}</Alert>
      <TransferSummary
        rows={[
          [t.rows.from, `${accountNames[from.type]} ${from.maskedNumber}`],
          [t.rows.to, recipientName ?? (to && `${accountNames[to.type]} ${to.maskedNumber}`)],
          [t.rows.amount, <Amount key="amount" cents={amountCents} />],
          [t.rows.fromSavings, overdraftCents > 0 && <Amount key="savings" cents={overdraftCents} />],
          [t.rows.note, note],
          [t.rows.date, formatDate(effectiveDate)],
          [t.rows.reference, <span key="reference" data-testid="transfer-reference" className="tabular">{reference}</span>],
        ]}
      />
      {overdraftCents !== reviewedOverdraftCents && <Alert severity="info" role="status" data-testid="overdraft-changed">{t.overdraftChanged}</Alert>}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <Button variant="contained" size="large" href={ROUTES.ACCOUNT(from.id)}>{t.toAccount}</Button>
        <Button variant="outlined" size="large" href={ROUTES.MOVE_MONEY}>{t.another}</Button>
      </Stack>
    </Stack>
  );
}
