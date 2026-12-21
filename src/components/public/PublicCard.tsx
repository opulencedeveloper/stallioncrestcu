import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";
import {
  colorTokens as c,
  darkBandTokens as d,
  publicTokens as p,
} from "@/theme/tokens";
import { display } from "./styles";

interface PublicCardProps {
  title: string;
  // Heading level inside its band.
  level?: "h3" | "h4";
  onDark?: boolean;
  // The gold stamp: a gold top edge and a badge with dark text.
  stamp?: string;
  children: ReactNode;
}

// A flat card with 20 px corners and 32 px padding (24 on phones), no
// shadow (design.md §13.1).
export default function PublicCard({
  title,
  level = "h3",
  onDark = false,
  stamp,
  children,
}: PublicCardProps) {
  return (
    <Box
      sx={{
        height: "100%",
        borderRadius: `${p.cardRadiusPx}px`,
        p: { xs: 3, sm: 4 },
        bgcolor: onDark ? d.surfaceElevatedDark : c.surface,
        color: onDark ? d.onDark : c.onSurface,
        border: onDark ? 0 : `1px solid ${c.outlineVariant}`,
        borderTop: stamp ? `4px solid ${c.tertiary}` : undefined,
        display: "flex",
        flexDirection: "column",
        gap: 1.5,
      }}
    >
      {stamp && (
        <Box
          component="span"
          sx={{
            alignSelf: "flex-start",
            px: 1.5,
            py: 0.25,
            borderRadius: 9999,
            bgcolor: c.tertiary,
            color: d.canvasDark,
            typography: "caption",
            fontWeight: 600,
          }}
        >
          {stamp}
        </Box>
      )}
      <Typography component={level} sx={{ ...display.card, color: "inherit" }}>
        {title}
      </Typography>
      <Box
        sx={{
          color: onDark ? d.onDarkMuted : c.onSurfaceVariant,
          typography: "body1",
        }}
      >
        {children}
      </Box>
    </Box>
  );
}
