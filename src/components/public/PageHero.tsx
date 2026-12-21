import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import { colorTokens as c, darkBandTokens as d } from "@/theme/tokens";
import Band from "./Band";
import { display, heroItem } from "./styles";

interface PageHeroProps {
  eyebrow: string;
  title: string;
  body: string;
  // Shown beside the text from md, below it on phones.
  aside?: ReactNode;
}

// The dark hero band of a public page (design.md §13.6): the page's one h1.
export default function PageHero({
  eyebrow,
  title,
  body,
  aside,
}: PageHeroProps) {
  return (
    <Band tone="dark" labelledBy="page-title" hero>
      <Box
        sx={{
          display: "grid",
          gap: { xs: 6, md: 4 },
          alignItems: "center",
          gridTemplateColumns: {
            xs: "minmax(0, 1fr)",
            md: aside ? "minmax(0, 7fr) minmax(0, 5fr)" : "1fr",
          },
        }}
      >
        <Stack spacing={3} sx={{ minWidth: 0, maxWidth: 900 }}>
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
            {eyebrow}
          </Typography>
          <Typography
            id="page-title"
            component="h1"
            sx={{
              ...display.page,
              color: d.onDark,
              overflowWrap: "break-word",
              ...heroItem(0),
            }}
          >
            {title}
          </Typography>
          <Typography
            sx={{
              ...display.prose,
              color: d.onDarkMuted,
              maxWidth: 640,
              ...heroItem(1),
            }}
          >
            {body}
          </Typography>
        </Stack>
        {aside && <Box sx={heroItem(2)}>{aside}</Box>}
      </Box>
    </Band>
  );
}
