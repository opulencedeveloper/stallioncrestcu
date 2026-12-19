import Typography from "@mui/material/Typography";
import { statementsContent as t } from "@/resources/accounts";
import { Statement } from "@/types/account";
import { formatDate, formatMonth } from "@/utils/date";
import { FeeResult } from "@/utils/enum";
import { formatCents } from "@/utils/money";

const monthName = (period: string) => formatMonth(period).split(" ")[0];

// What the month earned (savings, D57) or what was decided about its fee
// (checking, D58). Nothing before the job decided it.
export default function StatementNotes({ statement }: { statement: Statement }) {
  const { interest, fee, period } = statement;
  const month = monthName(period);
  let title: string | null = null;
  let text: string | null = null;
  if (interest) {
    title = t.interestTitle;
    if (interest.earnedCents === 0) text = t.interestNone(month);
    else if (interest.paidOn) text = t.interestPaid(month, formatCents(interest.earnedCents), formatDate(interest.paidOn));
    else text = t.interestPending(month, formatCents(interest.earnedCents));
  } else if (fee) {
    title = t.feeTitle;
    const on = formatDate(fee.decidedOn);
    text = {
      [FeeResult.Charged]: t.feeCharged(formatCents(fee.feeCents), on, formatCents(fee.averageCents)),
      [FeeResult.BalanceMet]: t.feeBalanceMet,
      [FeeResult.OpeningMonth]: t.feeOpeningMonth,
      [FeeResult.NotEnoughAvailable]: t.feeNotEnough(on),
      [FeeResult.AccountNotOpen]: t.feeNotOpen(on),
    }[fee.result];
  }
  if (!title || !text) return null;
  return (
    <div data-testid={interest ? "statement-interest" : "statement-fee"}>
      <Typography variant="h2" sx={{ fontSize: "1.375rem", mb: 1 }}>{title}</Typography>
      <Typography sx={{ mb: 4 }}>{text}</Typography>
    </div>
  );
}
