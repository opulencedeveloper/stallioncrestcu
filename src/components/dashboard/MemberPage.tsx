import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import { ChildrenProps } from "@/types/shared";

// The frame of every account page: content at most 1200 px wide.
export default function MemberPage({ children }: ChildrenProps) {
  return (
    <Box component="main" id="main" tabIndex={-1} sx={{ px: { xs: 2, sm: 3, lg: 4 }, py: { xs: 3, md: 5 }, "@media print": { p: 0 } }}>
      <Stack spacing={{ xs: 3, md: 4 }} sx={{ maxWidth: 1200, mx: "auto" }}>
        {children}
      </Stack>
    </Box>
  );
}
