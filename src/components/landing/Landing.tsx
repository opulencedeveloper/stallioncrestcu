import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Band from "@/components/public/Band";
import PhoneMockup from "@/components/public/PhoneMockup";
import PillButton from "@/components/public/PillButton";
import PointList from "@/components/public/PointList";
import PublicCard from "@/components/public/PublicCard";
import { cardColumns, display, focusRing, heroItem } from "@/components/public/styles";
import { ROUTES } from "@/constants/routes";
import { landingContent } from "@/resources/landing";
import { PUBLIC_PAGES } from "@/resources/public-site";
import { colorTokens as c, darkBandTokens as d } from "@/theme/tokens";
import type { PublicFacts } from "@/types/public-site";

const grid = {
  display: "grid",
  gap: 3,
  gridTemplateColumns: {
    xs: "minmax(0, 1fr)",
    sm: cardColumns(2),
    lg: cardColumns(3),
  },
} as const;

// The landing page (design.md §13.6): a dark hero with the mockup, then
// alternating bands, each labelled by its heading. Every number comes from
// config through `facts` (D85).
export default function Landing({ facts }: { facts: PublicFacts }) {
  const t = landingContent(facts);
  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ outline: "none" }}>
      <Band tone="dark" labelledBy="hero-title" hero>
        <Box
          sx={{
            display: "grid",
            gap: { xs: 6, md: 4 },
            alignItems: "center",
            gridTemplateColumns: {
              xs: "minmax(0, 1fr)",
              md: "minmax(0, 7fr) minmax(0, 5fr)",
            },
          }}
        >
          <Stack spacing={3} sx={{ minWidth: 0 }}>
            <Typography
              sx={{
                color: c.tertiary,
                fontWeight: 600,
                letterSpacing: "0.04em",
                textTransform: "uppercase",
                fontSize: "0.875rem",
                ...heroItem(0),
              }}
            >
              {t.hero.eyebrow}
            </Typography>
            <Typography
              id="hero-title"
              component="h1"
              sx={{
                ...display.hero,
                color: d.onDark,
                overflowWrap: "break-word",
                ...heroItem(0),
              }}
            >
              {t.hero.title}
            </Typography>
            <Typography
              sx={{
                ...display.prose,
                color: d.onDarkMuted,
                maxWidth: 620,
                ...heroItem(1),
              }}
            >
              {t.hero.body}
            </Typography>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={2}
              sx={heroItem(2)}
            >
              <PillButton href={ROUTES.SIGN_UP} tone="onDark" large>
                {t.hero.primary}
              </PillButton>
              <PillButton href={ROUTES.SIGN_IN} tone="onDarkOutlined" large>
                {t.hero.secondary}
              </PillButton>
            </Stack>
          </Stack>
          <Box sx={heroItem(3)}>
            <PhoneMockup label={t.mockup.label} />
          </Box>
        </Box>
      </Band>

      <Band tone="light" labelledBy="accounts-title" id="accounts">
        <Typography
          id="accounts-title"
          component="h2"
          sx={{ ...display.section, mb: 2 }}
        >
          {t.accounts.title}
        </Typography>
        <Typography
          sx={{
            ...display.prose,
            color: c.onSurfaceVariant,
            maxWidth: 720,
            mb: 5,
          }}
        >
          {t.accounts.intro}
        </Typography>
        <Box sx={grid}>
          {t.accounts.items.map((item) => (
            <PublicCard
              key={item.key}
              title={item.title}
              stamp={item.highlight}
            >
              <Typography
                component="p"
                className="tabular"
                sx={{
                  ...display.section,
                  fontSize: "clamp(32px, 3vw + 1rem, 48px)",
                  color: c.onSurface,
                  mt: 1,
                }}
              >
                {item.figure}
              </Typography>
              <Typography sx={{ mb: 2 }}>{item.figureLabel}</Typography>
              <Typography>{item.body}</Typography>
            </PublicCard>
          ))}
        </Box>
        <PillButton
          href={PUBLIC_PAGES.ACCOUNTS_AND_RATES}
          tone="onLightOutlined"
          sx={{ mt: 5 }}
        >
          {t.accounts.link}
        </PillButton>
      </Band>

      <Band tone="dark" labelledBy="features-title" id="features">
        <Typography
          id="features-title"
          component="h2"
          sx={{ ...display.section, mb: 5 }}
        >
          {t.features.title}
        </Typography>
        <Box sx={grid}>
          {t.features.items.map((item) => (
            <PublicCard key={item.title} title={item.title} onDark>
              <Typography>{item.body}</Typography>
            </PublicCard>
          ))}
        </Box>
        <PillButton
          href={PUBLIC_PAGES.FEATURES}
          tone="onDarkOutlined"
          sx={{ mt: 5 }}
        >
          {t.features.link}
        </PillButton>
      </Band>

      <Band tone="soft" labelledBy="security-title" id="security">
        <Box
          sx={{
            display: "grid",
            gap: 5,
            gridTemplateColumns: {
              xs: "minmax(0, 1fr)",
              md: "minmax(0, 5fr) minmax(0, 7fr)",
            },
          }}
        >
          <Box>
            <Typography
              id="security-title"
              component="h2"
              sx={{ ...display.section, mb: 4 }}
            >
              {t.security.title}
            </Typography>
            <PillButton href={PUBLIC_PAGES.SECURITY} tone="onLightOutlined">
              {t.security.link}
            </PillButton>
          </Box>
          <PointList points={t.security.points} />
        </Box>
      </Band>

      <Band tone="light" labelledBy="questions-title" id="questions">
        <Typography
          id="questions-title"
          component="h2"
          sx={{ ...display.section, mb: 5 }}
        >
          {t.questions.title}
        </Typography>
        <Box sx={grid}>
          {t.questions.items.map((item) => (
            <Box key={item.q}>
              <Typography component="h3" sx={{ ...display.card, mb: 1.5 }}>
                {item.q}
              </Typography>
              <Typography sx={{ color: c.onSurfaceVariant }}>
                {item.a}
              </Typography>
            </Box>
          ))}
        </Box>
        <PillButton
          href={PUBLIC_PAGES.HELP}
          tone="onLightOutlined"
          sx={{ mt: 5 }}
        >
          {t.questions.link}
        </PillButton>
        <Typography sx={{ mt: 3, color: c.onSurfaceVariant }}>
          {t.questions.contact}{" "}
          <Link href={`mailto:${t.questions.email}`} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, color: c.secondary, fontWeight: 500, overflowWrap: "anywhere", ...focusRing("light") }}>
            {t.questions.email}
          </Link>
          .
        </Typography>
      </Band>

      <Band tone="dark" labelledBy="closing-title">
        <Stack
          spacing={3}
          sx={{
            alignItems: { xs: "stretch", sm: "center" },
            textAlign: { sm: "center" },
          }}
        >
          <Typography
            id="closing-title"
            component="h2"
            sx={{ ...display.section, maxWidth: 900 }}
          >
            {t.closing.title}
          </Typography>
          <Typography
            sx={{ ...display.prose, color: d.onDarkMuted, maxWidth: 640 }}
          >
            {t.closing.body}
          </Typography>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <PillButton href={ROUTES.SIGN_UP} tone="onDark" large>
              {t.closing.primary}
            </PillButton>
            <PillButton href={ROUTES.SIGN_IN} tone="onDarkOutlined" large>
              {t.closing.secondary}
            </PillButton>
          </Stack>
        </Stack>
      </Band>
    </Box>
  );
}
