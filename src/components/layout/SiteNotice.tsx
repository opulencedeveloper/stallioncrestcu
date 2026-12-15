import Box from "@mui/material/Box";
import { siteNotice } from "@/resources/layout";
import { bottomNavHeightVar, siteNoticeZIndex } from "@/theme/tokens";

// The safeguard line on every page (SAFE-001, design.md §9): last in
// <body>, always in view at the bottom of the window, above the phone's
// bottom navigation and every MUI layer, with nothing to dismiss it. In
// print it is the last line of the document.
export default function SiteNotice() {
  return (
    <Box
      component="p"
      data-testid="site-notice"
      sx={{
        position: "sticky",
        bottom: `var(${bottomNavHeightVar})`,
        // The end of the page stops above the bottom navigation too.
        mb: `var(${bottomNavHeightVar})`,
        mt: 0,
        zIndex: siteNoticeZIndex,
        px: 1,
        py: 0.75,
        bgcolor: "surfaceContainer",
        borderTop: 1,
        borderColor: "outlineVariant",
        color: "text.secondary",
        typography: "caption",
        textAlign: "center",
        "@media print": { position: "static", mb: 0, borderColor: "transparent", bgcolor: "transparent" },
      }}
    >
      {siteNotice}
    </Box>
  );
}
