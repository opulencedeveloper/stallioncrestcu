import Chip from "@mui/material/Chip";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import { transactionsContent as t } from "@/resources/accounts";
import { Transaction, TransactionMarks as Marks } from "@/types/account";

const link = { display: "inline-flex", alignItems: "center", minHeight: 48 } as const;

// "Reversed", "Reversal of …" and "Disputed" in words as well as colour,
// with links both ways, and the row's own action (design.md, Phase 6B).
// The running balance is untouched: reversals and dispute journals are rows
// of their own.
export default function TransactionMarks({ row, marks }: { row: Transaction; marks: Marks }) {
  const action = marks.action?.(row) ?? null;
  if (!row.reversedBy && !row.reverses && !row.dispute && !action) return null;
  return (
    <Stack direction="row" useFlexGap data-testid="transaction-marks" sx={{ alignItems: "center", flexWrap: "wrap", columnGap: 1.5, width: "100%" }}>
      {row.reversedBy && (
        <>
          <Chip label={t.reversed} variant="outlined" size="small" data-testid="mark-reversed" sx={{ color: "text.secondary", borderColor: "outline" }} />
          <Link href={marks.referenceHref(row.reversedBy)} sx={link} data-testid="mark-see-reversal">
            {t.seeReversal}
          </Link>
        </>
      )}
      {row.reverses && (
        <Link href={marks.referenceHref(row.reverses)} sx={link} data-testid="mark-reversal-of">
          {t.reversalOf(row.reverses)}
        </Link>
      )}
      {row.dispute && (
        <>
          <Chip label={t.disputed} variant="outlined" size="small" data-testid="mark-disputed" sx={{ color: "warning.main", borderColor: "warning.main" }} />
          {marks.disputeHref && (
            <Link href={marks.disputeHref(row.dispute.id)} sx={link} data-testid="mark-see-dispute">
              {t.seeDispute}
            </Link>
          )}
        </>
      )}
      {action}
    </Stack>
  );
}
