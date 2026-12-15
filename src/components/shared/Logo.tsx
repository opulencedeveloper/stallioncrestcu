import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";

interface LogoProps {
  // White text and mark, for the navy brand panel.
  inverse?: boolean;
  size?: "small" | "medium";
}

// Stallion Crest wordmark with an abstract crest (our own drawing, design.md
// R1). Decorative: the visible name is the accessible text.
export default function Logo({ inverse = false, size = "medium" }: LogoProps) {
  const mark = size === "small" ? 28 : 36;
  return (
    <Box sx={{ display: "inline-flex", alignItems: "center", gap: 1 }}>
      <Box
        component="svg"
        viewBox="0 0 32 32"
        aria-hidden="true"
        focusable="false"
        sx={{ width: mark, height: mark, flex: "none" }}
      >
        <path d="M16 2 L28 7 V16 C28 23 22.5 28 16 30 C9.5 28 4 23 4 16 V7 Z" fill={inverse ? "#FFFFFF" : "#1B3A6B"} />
        <path d="M16 6 L24 9.5 V16 C24 21 20.5 24.5 16 26 C11.5 24.5 8 21 8 16 V9.5 Z" fill="#D9A92B" />
        <path d="M12 20 L14.5 12 L16 15 L17.5 12 L20 20 Z" fill={inverse ? "#1B3A6B" : "#1B3A6B"} />
      </Box>
      <Typography
        component="span"
        sx={{
          fontWeight: 600,
          fontSize: size === "small" ? "1rem" : "1.125rem",
          lineHeight: 1.2,
          color: inverse ? "#FFFFFF" : "primary.main",
          whiteSpace: "nowrap",
        }}
      >
        Stallion Crest
      </Typography>
    </Box>
  );
}
