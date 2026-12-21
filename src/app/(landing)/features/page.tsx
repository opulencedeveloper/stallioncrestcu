import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { Metadata } from "next";
import Band from "@/components/public/Band";
import ClosingBand from "@/components/public/ClosingBand";
import PageHero from "@/components/public/PageHero";
import PhoneMockup from "@/components/public/PhoneMockup";
import PublicCard from "@/components/public/PublicCard";
import { display } from "@/components/public/styles";
import { publicFacts } from "@/lib/server/public-site/facts";
import { describePage } from "@/resources/layout";
import {
  featuresContent,
  pageDescriptions,
  pageTitles,
} from "@/resources/public-site";

export const metadata: Metadata = {
  title: pageTitles.features,
  description: describePage(pageDescriptions.features),
};

const tones = ["light", "dark", "soft"] as const;
const slug = (title: string) => title.toLowerCase().replace(/[^a-z]+/g, "-");

export default async function FeaturesPage() {
  const t = featuresContent(await publicFacts());
  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ outline: "none" }}>
      <PageHero {...t.hero} aside={<PhoneMockup label={t.mockup.label} />} />
      {t.groups.map((group, index) => {
        const tone = tones[index % tones.length];
        const id = `${slug(group.title)}-title`;
        return (
          <Band key={group.title} tone={tone} labelledBy={id}>
            <Typography
              id={id}
              component="h2"
              sx={{ ...display.section, mb: 5 }}
            >
              {group.title}
            </Typography>
            <Box
              sx={{
                display: "grid",
                gap: 3,
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "repeat(2, minmax(0, 1fr))",
                  lg: `repeat(${Math.min(group.items.length, 4)}, minmax(0, 1fr))`,
                },
              }}
            >
              {group.items.map((item) => (
                <PublicCard
                  key={item.title}
                  title={item.title}
                  onDark={tone === "dark"}
                >
                  {item.body}
                </PublicCard>
              ))}
            </Box>
          </Band>
        );
      })}
      <ClosingBand id="features-closing-title" {...t.closing} />
    </Box>
  );
}
