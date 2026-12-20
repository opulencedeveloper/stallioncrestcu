import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Amount from "@/components/shared/Amount";
import TransferSummary from "@/components/transfers/TransferSummary";
import { Rows } from "@/components/staff/members/StaffSection";
import { transactionTypeNames } from "@/resources/accounts";
import { reverseContent as t } from "@/resources/reversals";
import { ReversalEntry, ReversalJournal } from "@/types/reversal";
import { formatDate } from "@/utils/date";
import { TransactionDirection } from "@/utils/enum";
import { formatCents } from "@/utils/money";

// The journal as a description list: reference, date, type and total.
export function JournalSummary({ journal }: { journal: ReversalJournal }) {
  return (
    <TransferSummary
      rows={[
        [t.rows.reference, <span key="reference" className="tabular" data-testid="reversal-reference">{journal.reference}</span>],
        [t.rows.date, formatDate(journal.effectiveDate)],
        [t.rows.type, transactionTypeNames[journal.type]],
        [t.rows.total, <Amount key="total" cents={journal.totalCents} />],
      ]}
    />
  );
}

// Every entry: masked account and short name, the side in words, amount.
export function EntryList({ entries, label, testId }: { entries: ReversalEntry[]; label: string; testId: string }) {
  return (
    <Rows label={label} testId={testId}>
      {entries.map((entry, index) => (
        <Stack component="li" key={`${entry.account}-${entry.side}-${index}`} direction="row" useFlexGap sx={{ justifyContent: "space-between", flexWrap: "wrap", columnGap: 2 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 500, overflowWrap: "anywhere" }}>
              <span className="tabular">{entry.account}</span>
              {entry.owner ? ` · ${entry.owner}` : ""}
            </Typography>
            <Typography variant="body2" color="textSecondary">{t.sides[entry.side]}</Typography>
          </Box>
          <Typography component="div" sx={{ fontWeight: 600 }}>
            <Amount cents={entry.amountCents} direction={entry.side === "credit" ? TransactionDirection.Credit : TransactionDirection.Debit} />
          </Typography>
        </Stack>
      ))}
    </Rows>
  );
}

// One line per account of what the reversal does (the confirm dialogs).
export function effectLines(effect: ReversalEntry[]): string[] {
  return effect.map((entry) =>
    t.line(
      entry.account,
      entry.owner,
      formatCents(entry.side === "credit" ? entry.amountCents : -entry.amountCents, { sign: "always" }),
      entry.availableBeforeCents === null ? null : formatCents(entry.availableBeforeCents),
      entry.availableAfterCents === null ? null : formatCents(entry.availableAfterCents),
    ),
  );
}

// How many members the reversal touches.
export const membersOf = (effect: ReversalEntry[]) => new Set(effect.filter((entry) => entry.owner).map((entry) => entry.owner)).size;
