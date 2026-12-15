import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { EmptyStateProps } from "@/types/account";

// Icon, one sentence, at most one action (design.md §11).
export default function EmptyState({ icon, text, action, testId }: EmptyStateProps) {
  return (
    <Stack data-testid={testId} direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { xs: "flex-start", sm: "center" }, py: 2 }}>
      <Box aria-hidden="true" sx={{ display: "grid", placeItems: "center", width: 48, height: 48, flex: "none", borderRadius: 2, bgcolor: "primary.light", color: "primary.dark" }}>
        {icon}
      </Box>
      <Typography sx={{ flex: 1 }}>{text}</Typography>
      {action}
    </Stack>
  );
}
