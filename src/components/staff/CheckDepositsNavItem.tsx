import Badge from "@mui/material/Badge";
import Button from "@mui/material/Button";
import { ROUTES } from "@/constants/routes";
import { staffDepositContent as t } from "@/resources/check-deposits";

// "Check deposits, 3 waiting" with a badge (design.md §7, D66). Like the
// 5A bell: its name is exactly what it shows (WCAG 2.5.3), so it has no
// separate label; the badge holds the whole count, never "99+", and there
// is no badge at 0, because MUI keeps the last count in a fading badge and
// axe reads a badge's text even under aria-hidden.
export default function CheckDepositsNavItem({ waiting, isCurrent }: { waiting: number; isCurrent: boolean }) {
  const label = t.navWaiting(waiting);
  return (
    <Button
      href={ROUTES.STAFF_CHECK_DEPOSITS}
      aria-current={isCurrent ? "page" : undefined}
      data-testid="staff-nav-deposits"
      data-count={waiting}
      sx={{ px: { xs: 1, sm: 2 }, fontWeight: isCurrent ? 700 : 500, textAlign: "left" }}
    >
      {waiting > 0 ? (
        <Badge badgeContent={waiting} color="error" max={Number.MAX_SAFE_INTEGER} aria-hidden="true" sx={{ "& .MuiBadge-badge": { position: "static", transform: "none", mr: 1 } }}>
          <span />
        </Badge>
      ) : null}
      {label}
    </Button>
  );
}
