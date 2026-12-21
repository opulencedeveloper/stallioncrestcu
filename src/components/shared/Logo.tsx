import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { BRAND } from "@/constants/brand";

interface LogoProps {
  // White T and word, for dark surfaces (the brand panel, the dark bands,
  // the card face). The coin is gold on both.
  inverse?: boolean;
  size?: "small" | "medium";
  // The mark alone, where the whole logo doesn't fit.
  markOnly?: boolean;
}

// The mark's own drawing (owner, 2026-12-21; design.md R1): a solid T with a
// curved inner corner on the left and a gold coin under its right arm, in a
// 48 × 48 box. No frame, shield, crest, gradient or shadow. The same paths
// are in src/app/icon.svg, favicon.ico and apple-icon.png.
export const LOGO_T_PATH = "M5 7H43V16H29V42H20V25C20 20 16.5 16 11.5 16H5Z";
export const LOGO_COIN = { cx: 37, cy: 25.5, r: 5.5 } as const;
export const LOGO_COLORS = { navy: "#1B3A6B", white: "#FFFFFF", gold: "#D9A92B" } as const;

// Units of the 48-unit box. The T leaves 5 units free at its sides, so 6 more
// around the logo give the clear space of at least the coin's width (11).
const BOX_UNITS = 48;
const EXTRA_CLEAR_UNITS = 6;

// Decorative: the visible word is the accessible text; the mark alone takes
// the name as its label.
export default function Logo({ inverse = false, size = "medium", markOnly = false }: LogoProps) {
  const mark = size === "small" ? 28 : 36;
  const clear = (mark * EXTRA_CLEAR_UNITS) / BOX_UNITS;
  return (
    <Box
      data-testid="logo"
      data-logo={markOnly ? "mark" : "full"}
      sx={{ display: "inline-flex", alignItems: "center", gap: `${clear}px`, p: `${clear}px`, flex: "none" }}
    >
      <Box
        component="svg"
        viewBox={`0 0 ${BOX_UNITS} ${BOX_UNITS}`}
        role={markOnly ? "img" : undefined}
        aria-label={markOnly ? BRAND.NAME : undefined}
        aria-hidden={markOnly ? undefined : "true"}
        focusable="false"
        data-testid="logo-mark"
        sx={{ width: mark, height: mark, flex: "none", display: "block" }}
      >
        <path d={LOGO_T_PATH} fill={inverse ? LOGO_COLORS.white : LOGO_COLORS.navy} />
        <circle cx={LOGO_COIN.cx} cy={LOGO_COIN.cy} r={LOGO_COIN.r} fill={LOGO_COLORS.gold} />
      </Box>
      {!markOnly && (
        <Typography
          component="span"
          data-testid="logo-word"
          sx={{
            fontWeight: 600,
            letterSpacing: "-0.02em",
            fontSize: size === "small" ? "1.0625rem" : "1.25rem",
            lineHeight: 1.2,
            color: inverse ? LOGO_COLORS.white : LOGO_COLORS.navy,
            whiteSpace: "nowrap",
          }}
        >
          {BRAND.NAME}
        </Typography>
      )}
    </Box>
  );
}
