import Link from "@mui/material/Link";

// First focusable element on every page: jumps past the header and navigation.
// A plain <a>, not next/link: only the browser's own anchor navigation moves
// keyboard focus to the target; the router just scrolls.
export default function SkipLink() {
  return (
    <Link
      component="a"
      href="#main"
      sx={{
        position: "absolute",
        left: 8,
        top: -100,
        zIndex: 1700,
        bgcolor: "background.paper",
        px: 2,
        minHeight: 48,
        display: "inline-flex",
        alignItems: "center",
        "&:focus": { top: 8 },
      }}
    >
      Skip to main content
    </Link>
  );
}
