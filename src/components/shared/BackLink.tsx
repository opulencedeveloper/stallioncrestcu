import ArrowBackRounded from "@mui/icons-material/ArrowBackRounded";
import Link from "@mui/material/Link";

// One level up.
export default function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} data-screen-only="" sx={{ display: "inline-flex", alignItems: "center", alignSelf: "flex-start", gap: 1, minHeight: 48 }}>
      <ArrowBackRounded aria-hidden="true" fontSize="small" />
      {label}
    </Link>
  );
}
