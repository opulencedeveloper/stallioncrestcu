import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import Band from "@/components/public/Band";
import ClosingBand from "@/components/public/ClosingBand";
import PageHero from "@/components/public/PageHero";
import PointList from "@/components/public/PointList";
import { display } from "@/components/public/styles";
import { publicFacts } from "@/lib/server/public-site/facts";
import { describePage } from "@/resources/layout";
import {
  pageDescriptions,
  pageTitles,
  securityContent,
} from "@/resources/public-site";

export const metadata: Metadata = {
  title: pageTitles.security,
  description: describePage(pageDescriptions.security),
};

const tones = ["light", "dark", "soft"] as const;

export default async function SecurityPage() {
  const t = securityContent(await publicFacts());
  const sections = [...t.sections, t.advice];
  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ outline: "none" }}>
      <PageHero {...t.hero} />
      {sections.map((section, index) => {
        const tone = tones[index % tones.length];
        const id = `security-${index + 1}-title`;
        return (
          <Band key={section.title} tone={tone} labelledBy={id}>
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
              <Typography id={id} component="h2" sx={display.section}>
                {section.title}
              </Typography>
              <PointList points={section.points} onDark={tone === "dark"} />
            </Box>
          </Band>
        );
      })}
      <ClosingBand id="security-closing-title" {...t.closing} />
    </Box>
  );
}
