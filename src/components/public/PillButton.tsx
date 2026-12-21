import Button, { type ButtonProps } from "@mui/material/Button";
import {
  colorTokens as c,
  darkBandTokens as d,
  publicTokens as p,
} from "@/theme/tokens";
import { focusRing } from "./styles";

type PillTone = "onDark" | "onDarkOutlined" | "onLight" | "onLightOutlined";

interface PillButtonProps extends Omit<ButtonProps, "color" | "variant"> {
  tone: PillTone;
  large?: boolean;
}

// The pills of the public pages (design.md §13.3): a white pill with black
// text and an outlined white one on dark bands; a navy pill with white text
// and an outlined navy one on white. At least 48 px (56 px for the hero
// pair). Hover changes the colour, press scales a little (150 ms).
const looks: Record<PillTone, object> = {
  onDark: {
    bgcolor: d.onDark,
    color: d.canvasDark,
    border: `1px solid ${d.onDark}`,
    "&:hover": { bgcolor: "#E4E6EA" },
  },
  onDarkOutlined: {
    bgcolor: "transparent",
    color: d.onDark,
    border: `1px solid ${d.onDark}`,
    "&:hover": { bgcolor: "rgba(255,255,255,0.12)" },
  },
  onLight: {
    bgcolor: c.primary,
    color: c.onPrimary,
    border: `1px solid ${c.primary}`,
    "&:hover": { bgcolor: c.onPrimaryContainer },
  },
  onLightOutlined: {
    bgcolor: "transparent",
    color: c.primary,
    border: `1px solid ${c.primary}`,
    "&:hover": { bgcolor: c.primaryContainer },
  },
};

export default function PillButton({
  tone,
  large = false,
  sx,
  ...props
}: PillButtonProps) {
  return (
    <Button
      disableElevation
      {...props}
      sx={[
        {
          borderRadius: 9999,
          minHeight: large ? p.heroPillPx : 48,
          px: 3.5,
          fontSize: "1rem",
          fontWeight: 600,
          // One line at normal size; enlarged text wraps inside the pill.
          textAlign: "center",
          maxWidth: "100%",
          transition: "background-color 150ms, transform 150ms",
          "&:active": { transform: "scale(0.98)" },
          "@media (prefers-reduced-motion: reduce)": {
            transition: "none",
            "&:active": { transform: "none" },
          },
          ...looks[tone],
          ...focusRing(tone.startsWith("onDark") ? "dark" : "light"),
        },
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    />
  );
}
