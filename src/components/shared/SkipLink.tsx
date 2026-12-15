import Link from "@mui/material/Link";

// First focusable element on every page: jumps past the banner and header.
export default function SkipLink() {
  return (
    <Link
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
