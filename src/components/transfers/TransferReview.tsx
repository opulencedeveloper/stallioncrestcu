import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Amount from "@/components/shared/Amount";
import TransferSummary from "@/components/transfers/TransferSummary";
import { accountNames } from "@/resources/accounts";
import { moveMoneyContent as t } from "@/resources/transfers";
import { TransferReviewProps } from "@/types/transfer";
import { formatDate } from "@/utils/date";

export default function TransferReview({ heading, today, request, isLoading, onSend, onChangeDetails }: TransferReviewProps) {
  const { kind, from, to, recipient, amountCents, overdraftCents, note, isUnknown } = request;
  return (
    <Stack spacing={3} sx={{ maxWidth: 560 }}>
      <Stack spacing={1}>
        {heading}
        {!isUnknown && <Typography color="textSecondary">{recipient ? `${t.reviewIntro} ${t.checkName}` : t.reviewIntro}</Typography>}
      </Stack>
      {isUnknown && (
        <Alert severity="warning" role="alert" data-testid="transfer-unknown">
          <AlertTitle>{t.unknownTitle}</AlertTitle>
          {t.unknownReview}
        </Alert>
      )}
      <TransferSummary
        rows={[
          [t.rows.from, `${accountNames[from.type]} ${from.maskedNumber}`],
          [t.rows.to, recipient?.name ?? (to && `${accountNames[to.type]} ${to.maskedNumber}`)],
          [t.rows.amount, <Amount key="amount" cents={amountCents} />],
          [t.rows.fromSavings, overdraftCents > 0 && <Amount key="savings" cents={overdraftCents} />],
          [t.rows.note, note],
          [t.rows.date, today && formatDate(today)],
        ]}
      />
      {recipient?.newRecipient && !recipient.newRecipient.endsAt && <Typography variant="body2" color="textSecondary">{t.firstTransfer}</Typography>}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <Button variant="contained" size="large" onClick={onSend} disabled={isLoading} data-testid="transfer-send">
          {isLoading ? t.sending : isUnknown ? t.tryAgain : t.send[kind]}
        </Button>
        <Button variant="text" size="large" onClick={onChangeDetails} disabled={isLoading}>
          {t.change}
        </Button>
      </Stack>
    </Stack>
  );
}
