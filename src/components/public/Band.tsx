import Box from "@mui/material/Box";
import type { ReactNode } from "react";
import { publicTokens as p } from "@/theme/tokens";
import { bandColors, bandPadding, contentWidth, type Tone } from "./styles";

interface BandProps {
  tone: Tone;
  // The id of the band's heading, which labels it.
  labelledBy: string;
  children: ReactNode;
  // The hero is never hidden: it moves by its own items (heroItem).
  hero?: boolean;
  id?: string;
}

// A full-bleed band (design.md §13.1). Its content fades and rises once when
// it first scrolls into view (RevealBands sets data-reveal); the background
// never moves. Without the script, or with reduced motion, it is simply
// there.
export default function Band({
  tone,
  labelledBy,
  children,
  hero = false,
  id,
}: BandProps) {
  const colors = bandColors[tone];
  return (
    <Box
      component="section"
      id={id}
      aria-labelledby={labelledBy}
      sx={{
        bgcolor: colors.bgcolor,
        color: colors.color,
        ...bandPadding,
        overflow: "hidden",
      }}
    >
      <Box
        {...(!hero && { "data-band": "" })}
        sx={{
          ...contentWidth,
          "&[data-reveal=pending]": {
            opacity: 0,
            transform: "translateY(24px)",
          },
          "&[data-reveal=shown]": {
            transition: `opacity 500ms ${p.easing}, transform 500ms ${p.easing}`,
          },
          "@media (prefers-reduced-motion: reduce)": {
            "&[data-reveal]": {
              opacity: 1,
              transform: "none",
              transition: "none",
            },
          },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
