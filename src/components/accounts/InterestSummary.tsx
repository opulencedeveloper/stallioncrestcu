import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Typography from "@mui/material/Typography";
import Amount from "@/components/shared/Amount";
import { accountsContent as t } from "@/resources/accounts";
import { InterestSummary as Summary } from "@/types/account";
import { formatRate } from "@/utils/money";

// The savings account's interest (D57; design.md, Phase 5A).
export default function InterestSummary({ interest }: { interest: Summary }) {
  return (
    <Card>
      <CardContent sx={{ p: { xs: 2, sm: 3 } }}>
        <Typography variant="h2" sx={{ fontSize: "1.375rem", mb: 1 }}>{t.interestTitle}</Typography>
        <Box
          component="dl"
          data-testid="interest-summary"
          sx={{ m: 0, maxWidth: 560, "& > div": { display: "flex", flexWrap: "wrap", justifyContent: "space-between", columnGap: 2, py: 1, borderTop: 1, borderColor: "outlineVariant" }, "& dt": { color: "text.secondary" }, "& dd": { m: 0, ml: "auto", fontWeight: 600 } }}
        >
          <div>
            <dt>{t.interestRateLabel}</dt>
            <dd data-testid="interest-rate">{formatRate(interest.rateBps)}</dd>
          </div>
          <div>
            <dt>{t.apyLabel}</dt>
            <dd data-testid="interest-apy">{formatRate(interest.apyBps)}</dd>
          </div>
          <div>
            <dt>{t.earnedThisMonth}</dt>
            <dd data-testid="interest-earned">
              <Amount cents={interest.earnedThisMonthCents} />
            </dd>
          </div>
          <div>
            <dt>{t.paidThisYear}</dt>
            <dd data-testid="interest-paid-year">
              <Amount cents={interest.paidThisYearCents} />
            </dd>
          </div>
        </Box>
        <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>{t.interestNote}</Typography>
      </CardContent>
    </Card>
  );
}
