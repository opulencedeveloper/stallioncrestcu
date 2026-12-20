"use client";

import PrintRounded from "@mui/icons-material/PrintRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import TransactionRows from "@/components/accounts/TransactionRows";
import Amount from "@/components/shared/Amount";
import StatementNotes from "@/components/statements/StatementNotes";
import { accountNames, statementsContent as t } from "@/resources/accounts";
import { siteContent } from "@/resources/layout";
import { Statement } from "@/types/account";
import { formatDate, formatMonth } from "@/utils/date";

// One month of one account, on screen and on paper (design.md §9). Staff
// see the member's own statement layout (D68).
export default function StatementBody({ statement }: { statement: Statement }) {
  return (
    // Plain blocks, not flex: rows inside a flex box may not break over
    // printed pages.
    <Box data-printable="" data-testid="statement">
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ justifyContent: "space-between", alignItems: { xs: "stretch", sm: "flex-start" }, mb: 3 }}>
        <div>
          <Typography color="textSecondary">{siteContent.fullName}</Typography>
          <Typography variant="h1">{t.statementFor(formatMonth(statement.period))}</Typography>
        </div>
        <Button variant="contained" startIcon={<PrintRounded />} onClick={() => window.print()} data-screen-only="" sx={{ flex: "none" }}>
          {t.print}
        </Button>
      </Stack>

      <Box component="dl" sx={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr)", columnGap: 3, rowGap: 0.5, m: 0, mb: 3, "& dt": { color: "text.secondary" }, "& dd": { m: 0, overflowWrap: "anywhere" } }}>
        <dt>{t.member}</dt>
        <dd>{statement.memberName}</dd>
        <dt>{t.account}</dt>
        <dd>
          {accountNames[statement.account.type]} <span className="tabular">{statement.account.maskedNumber}</span>
        </dd>
        <dt>{t.dates}</dt>
        <dd>{t.period(formatDate(statement.startDate), formatDate(statement.endDate))}</dd>
      </Box>

      <Typography variant="h2" sx={{ fontSize: "1.375rem", mb: 1 }}>{t.summary}</Typography>
      <Box
        component="dl"
        data-testid="statement-totals"
        sx={{ m: 0, mb: 4, maxWidth: 480, "& > div": { display: "flex", flexWrap: "wrap", justifyContent: "space-between", columnGap: 2, py: 1, borderTop: 1, borderColor: "outlineVariant" }, "& dd": { m: 0, ml: "auto", fontWeight: 600 } }}
      >
        {[
          [t.opening, statement.openingBalanceCents],
          [t.credits, statement.creditsCents],
          [t.debits, statement.debitsCents],
          [t.closing, statement.closingBalanceCents],
        ].map(([label, cents]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <Amount cents={cents as number} />
            </dd>
          </div>
        ))}
      </Box>

      <StatementNotes statement={statement} />

      <Typography variant="h2" sx={{ fontSize: "1.375rem", mb: 1 }}>{t.transactions}</Typography>
      {statement.transactions.length ? (
        <TransactionRows transactions={statement.transactions} label={t.transactions} printable />
      ) : (
        <Typography data-testid="statement-no-activity">{t.noActivity}</Typography>
      )}
    </Box>
  );
}
