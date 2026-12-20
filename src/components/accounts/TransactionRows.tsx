import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableFooter from "@mui/material/TableFooter";
import TableHead from "@mui/material/TableHead";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import TransactionMarks from "@/components/accounts/TransactionMarks";
import Amount from "@/components/shared/Amount";
import { transactionsContent as t, transactionTypeName } from "@/resources/accounts";
import { TransactionRowsProps } from "@/types/account";
import { formatDate } from "@/utils/date";

const right = { textAlign: "right", width: "1%", whiteSpace: "nowrap" } as const;

// The rows of an account: a list on phones, a table from 840 px and on
// paper. Both are in the page and CSS shows one, so nothing jumps.
export default function TransactionRows({ transactions, label, hidden = false, listOnly = false, printable = false, marks }: TransactionRowsProps) {
  return (
    <>
      <Box
        component="ul"
        aria-label={label}
        data-testid="transaction-list"
        data-screen-only={printable ? "" : undefined}
        sx={{ listStyle: "none", m: 0, p: 0, display: listOnly ? "block" : { md: "none" } }}
      >
        {transactions.map((row) => (
          <Box component="li" key={`${"accountName" in row ? row.accountName : ""}${row.reference}`} data-testid="transaction" sx={{ py: 1.5, borderTop: 1, borderColor: "outlineVariant" }}>
            <Stack direction="row" spacing={2} sx={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <Typography sx={{ fontWeight: 500, minWidth: 0, overflowWrap: "anywhere" }} data-testid="transaction-memo">
                {row.memo}
              </Typography>
              <Typography component="div" sx={{ fontWeight: 600, flex: "none" }}>
                <Amount cents={row.amountCents} direction={row.direction} hidden={hidden} />
              </Typography>
            </Stack>
            <Stack direction="row" useFlexGap sx={{ justifyContent: "space-between", flexWrap: "wrap", columnGap: 2 }}>
              <Typography variant="body2" color="textSecondary">
                {"accountName" in row ? `${formatDate(row.effectiveDate)} · ${row.accountName}` : `${formatDate(row.effectiveDate)} · ${transactionTypeName(row)}`}
              </Typography>
              {!listOnly && (
                <Typography variant="body2" color="textSecondary" component="div" sx={{ ml: "auto" }}>
                  {t.balanceAfter} <Amount cents={row.balanceAfterCents} hidden={hidden} />
                </Typography>
              )}
              {!listOnly && (
                <Typography variant="body2" color="textSecondary" className="tabular" sx={{ width: "100%" }}>
                  {row.reference}
                </Typography>
              )}
              {marks && <TransactionMarks row={row} marks={marks} />}
            </Stack>
          </Box>
        ))}
      </Box>

      {!listOnly && (
        <Table
          aria-label={label}
          data-testid="transaction-table"
          sx={{ display: { xs: "none", md: "table" }, "& td": { verticalAlign: "baseline" }, ...(printable && { "@media print": { display: "table", "& td, & th": { py: 0.75, px: 1 } } }) }}
        >
          <TableHead>
            <TableRow>
              <TableCell>{t.columns.date}</TableCell>
              <TableCell>{t.columns.description}</TableCell>
              <TableCell>{t.columns.type}</TableCell>
              <TableCell sx={right}>{t.columns.amount}</TableCell>
              <TableCell sx={right}>{t.columns.balance}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {transactions.map((row) => (
              <TableRow key={row.reference} data-testid="transaction">
                <TableCell sx={{ whiteSpace: "nowrap" }}>{formatDate(row.effectiveDate)}</TableCell>
                <TableCell>
                  <Box component="span" data-testid="transaction-memo" sx={{ display: "block", overflowWrap: "anywhere" }}>{row.memo}</Box>
                  <Typography component="span" variant="caption" color="textSecondary" className="tabular">
                    {row.reference}
                  </Typography>
                  {marks && <TransactionMarks row={row} marks={marks} />}
                </TableCell>
                <TableCell>{transactionTypeName(row)}</TableCell>
                <TableCell sx={{ ...right, fontWeight: 600 }}>
                  <Amount cents={row.amountCents} direction={row.direction} hidden={hidden} />
                </TableCell>
                <TableCell sx={right}>
                  <Amount cents={row.balanceAfterCents} hidden={hidden} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          {printable && (
            // Repeats on every printed page: the room the footer line is in.
            <TableFooter aria-hidden="true" sx={{ display: "none", "@media print": { display: "table-footer-group" } }}>
              <TableRow>
                <TableCell colSpan={5} sx={{ height: 32, border: 0 }} />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      )}
    </>
  );
}
