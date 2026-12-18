import Alert from "@mui/material/Alert";
import AlertTitle from "@mui/material/AlertTitle";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Amount from "@/components/shared/Amount";
import ExternalTiming from "@/components/transfers/ExternalTiming";
import ScheduleTimingText from "@/components/transfers/ScheduleTimingText";
import TransferSummary from "@/components/transfers/TransferSummary";
import { accountNames } from "@/resources/accounts";
import { externalContent } from "@/resources/external-transfers";
import { billPayContent } from "@/resources/payees";
import { scheduleContent } from "@/resources/schedules";
import { moveMoneyContent as t } from "@/resources/transfers";
import { TransferReviewProps } from "@/types/transfer";
import { formatDate } from "@/utils/date";
import { MoveKind, TransferKind } from "@/utils/enum";
import { externalDates, linkedName, payeeName } from "@/utils/external-transfers";
import { lastDate, transferKindOf } from "@/utils/schedules";

export default function TransferReview({ heading, today, request, isLoading, onSend, onChangeDetails }: TransferReviewProps) {
  const { kind, from, to, recipient, external, payment, repeat, amountCents, overdraftCents, note, isUnknown } = request;
  const here = `${accountNames[from.type]} ${from.maskedNumber}`;
  const there = external ? linkedName(external.linked) : payment ? payeeName(payment.payee) : (recipient?.name ?? (to && `${accountNames[to.type]} ${to.maskedNumber}`));
  const isIn = external?.direction === TransferKind.ExternalIn;
  const transferKind = transferKindOf(kind, external?.direction ?? TransferKind.ExternalOut);
  const now = external?.schedule ?? payment?.schedule ?? null;

  let dates: [string, string | null][] = [[t.rows.date, today && formatDate(today)]];
  if (repeat) {
    const { rule } = repeat;
    dates = [
      [t.rowsWhen, scheduleContent.words(rule, rule.startDate)],
      [t.rowsEnds, scheduleContent.endWords(transferKind, rule, lastDate(rule, rule.startDate, 0))],
    ];
  } else if (now) dates = externalDates(transferKind as Exclude<TransferKind, TransferKind.Internal | TransferKind.P2p>, now);

  const intro = repeat ? t.scheduleIntro : recipient ? `${t.reviewIntro} ${t.checkName}` : t.reviewIntro;
  let label = payment ? billPayContent.send : external ? externalContent.send[external.direction] : t.send[kind as MoveKind.Internal | MoveKind.P2p];
  if (repeat) label = t.setUp;

  return (
    <Stack spacing={3} sx={{ maxWidth: 560 }}>
      <Stack spacing={1}>
        {heading}
        {!isUnknown && <Typography color="textSecondary">{intro}</Typography>}
      </Stack>
      {isUnknown && (
        <Alert severity="warning" role="alert" data-testid="transfer-unknown">
          <AlertTitle>{t.unknownTitle}</AlertTitle>
          {t.unknownReview}
        </Alert>
      )}
      <TransferSummary
        rows={[
          [t.rows.from, isIn ? there : here],
          [t.rows.to, isIn ? here : there],
          [t.rows.amount, <Amount key="amount" cents={amountCents} />],
          [t.rows.fromSavings, overdraftCents > 0 && <Amount key="savings" cents={overdraftCents} />],
          [t.rows.note, note],
          ...dates,
        ]}
      />
      {repeat && <ScheduleTimingText kind={transferKind} timing={repeat.timing} />}
      {!repeat && external && <ExternalTiming direction={external.direction} dates={external.schedule} />}
      {!repeat && payment?.schedule && <ExternalTiming direction={TransferKind.BillPay} dates={payment.schedule} />}
      {!repeat && recipient?.newRecipient && !recipient.newRecipient.endsAt && <Typography variant="body2" color="textSecondary">{t.firstTransfer}</Typography>}
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
        <Button variant="contained" size="large" onClick={onSend} disabled={isLoading} data-testid="transfer-send">
          {isLoading ? t.sending : isUnknown ? t.tryAgain : label}
        </Button>
        <Button variant="text" size="large" onClick={onChangeDetails} disabled={isLoading}>
          {t.change}
        </Button>
      </Stack>
    </Stack>
  );
}
