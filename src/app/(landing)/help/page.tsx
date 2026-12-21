import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import Band from "@/components/public/Band";
import ClosingBand from "@/components/public/ClosingBand";
import HelpQuestion from "@/components/public/HelpQuestion";
import PageHero from "@/components/public/PageHero";
import { display } from "@/components/public/styles";
import { publicFacts } from "@/lib/server/public-site/facts";
import { describePage } from "@/resources/layout";
import {
  helpContent,
  pageDescriptions,
  pageTitles,
} from "@/resources/public-site";

export const metadata: Metadata = {
  title: pageTitles.help,
  description: describePage(pageDescriptions.help),
};

export default async function HelpPage() {
  const t = helpContent(await publicFacts());
  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ outline: "none" }}>
      <PageHero {...t.hero} />
      <Band tone="light" labelledBy="help-groups-title">
        <Typography
          id="help-groups-title"
          component="h2"
          sx={{ ...display.section, mb: 6 }}
        >
          {t.listTitle}
        </Typography>
        <Box sx={{ display: "grid", gap: 7, maxWidth: 880 }}>
          {t.groups.map((group) => (
            <Box component="section" key={group.title} aria-label={group.title}>
              <Typography component="h3" sx={{ ...display.card, mb: 1 }}>
                {group.title}
              </Typography>
              {group.items.map((item) => (
                <HelpQuestion key={item.q} question={item.q} answer={item.a} />
              ))}
            </Box>
          ))}
        </Box>
      </Band>
      <ClosingBand id="help-closing-title" {...t.closing} />
    </Box>
  );
}
