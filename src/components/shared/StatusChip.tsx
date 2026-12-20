import Chip from "@mui/material/Chip";

export type StatusTone = "warning" | "success" | "error" | "secondary" | "neutral";

// A state in words on a light surface with an outline (design.md §11): the
// word says it, the colour is an extra.
export default function StatusChip({ label, tone, testId }: { label: string; tone: StatusTone; testId: string }) {
  return (
    <Chip
      size="small"
      variant="outlined"
      label={label}
      data-testid={testId}
      data-tone={tone}
      sx={{ color: tone === "neutral" ? "text.secondary" : `${tone}.main`, borderColor: "currentColor", bgcolor: "background.paper", fontWeight: 600 }}
    />
  );
}
