import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import Band from "@/components/public/Band";
import ClosingBand from "@/components/public/ClosingBand";
import PageHero from "@/components/public/PageHero";
import PointList from "@/components/public/PointList";
import RatesTable from "@/components/public/RatesTable";
import { display } from "@/components/public/styles";
import { publicFacts } from "@/lib/server/public-site/facts";
import { describePage } from "@/resources/layout";
import {
  accountsAndRatesContent,
  pageDescriptions,
  pageTitles,
} from "@/resources/public-site";
import { colorTokens as c } from "@/theme/tokens";

export const metadata: Metadata = {
  title: pageTitles.accountsAndRates,
  description: describePage(pageDescriptions.accountsAndRates),
};

export default async function AccountsAndRatesPage() {
  const t = accountsAndRatesContent(await publicFacts());
  const accounts = [
    { id: "checking", tone: "soft", ...t.checking },
    { id: "savings", tone: "dark", ...t.savings },
    { id: "certificate", tone: "light", ...t.certificate },
  ] as const;
  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ outline: "none" }}>
      <PageHero {...t.hero} />
      <Band tone="light" labelledBy="rates-title">
        <Typography
          id="rates-title"
          component="h2"
          sx={{ ...display.section, mb: 4 }}
        >
          {t.table.title}
        </Typography>
        <RatesTable
          caption={t.table.caption}
          columns={t.table.columns}
          rows={t.table.rows}
        />
        <Typography sx={{ mt: 3, color: c.onSurfaceVariant }}>
          {t.table.note}
        </Typography>
      </Band>
      {accounts.map((account) => (
        <Band
          key={account.id}
          tone={account.tone}
          labelledBy={`${account.id}-title`}
          id={account.id}
        >
          <Box
            sx={{
              display: "grid",
              gap: 4,
              gridTemplateColumns: {
                xs: "minmax(0, 1fr)",
                md: "minmax(0, 4fr) minmax(0, 8fr)",
              },
            }}
          >
            <Typography
              id={`${account.id}-title`}
              component="h2"
              sx={display.section}
            >
              {account.title}
            </Typography>
            <PointList
              points={account.points}
              onDark={account.tone === "dark"}
            />
          </Box>
        </Band>
      ))}
      <ClosingBand id="rates-closing-title" {...t.closing} />
    </Box>
  );
}
