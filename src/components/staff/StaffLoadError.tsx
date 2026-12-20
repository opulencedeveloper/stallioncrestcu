import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Link from "@mui/material/Link";
import { ROUTES } from "@/constants/routes";
import { staffHomeContent as t } from "@/resources/staff";
import { StaffLoadErrorProps } from "@/types/staff";

// A staff page that couldn't load. A refusal for the role (403) can't be
// helped by trying again: it offers the way back to the console home
// instead (Phase 6A task 1b). Anything else keeps its retry.
export default function StaffLoadError({ message, status, onRetry }: StaffLoadErrorProps) {
  if (status === 403) {
    return (
      <Alert severity="error" role="alert" data-testid="staff-no-permission">
        {t.noPermission}{" "}
        <Link href={ROUTES.STAFF_HOME} sx={{ display: "inline-flex", alignItems: "center", minHeight: 48, fontWeight: 600 }}>
          {t.backHome}
        </Link>
      </Alert>
    );
  }
  return (
    <Alert severity="error" role="alert" data-testid="load-error" action={<Button color="inherit" onClick={onRetry}>{t.tryAgain}</Button>}>
      {message}
    </Alert>
  );
}
