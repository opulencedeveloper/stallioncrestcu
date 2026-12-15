import Box from "@mui/material/Box";
import { visuallyHidden } from "@mui/utils";
import { accountsContent as t, directionNames } from "@/resources/accounts";
import { AmountProps } from "@/types/account";
import { TransactionDirection } from "@/utils/enum";
import { formatCents } from "@/utils/money";

// Every amount on a member page (design.md §10). Never cut off or wrapped;
// a credit or debit is told by its sign and, for screen readers, a word:
// colour is only an extra.
export default function Amount({ cents, direction, hidden = false }: AmountProps) {
  if (hidden) {
    return (
      <Box component="span">
        <Box component="span" sx={visuallyHidden}>{t.balanceHidden}</Box>
        <span aria-hidden="true">••••••</span>
      </Box>
    );
  }
  const isCredit = direction === TransactionDirection.Credit;
  return (
    <Box component="span" sx={{ position: "relative" }}>
      {direction && <Box component="span" sx={visuallyHidden}>{`${directionNames[direction]} `}</Box>}
      <Box component="span" data-amount="" sx={{ display: "inline-block", ...(isCredit && { color: "success.main" }) }}>
        {direction ? formatCents(isCredit ? cents : -cents, { sign: "always" }) : formatCents(cents)}
      </Box>
    </Box>
  );
}
