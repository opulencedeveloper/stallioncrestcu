import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import { accountsContent as t } from "@/resources/accounts";
import { LoadErrorProps } from "@/types/account";

// What went wrong, and a way to try again.
export default function LoadError({ message, onRetry }: LoadErrorProps) {
  return (
    <Alert severity="error" role="alert" data-testid="load-error" action={<Button color="inherit" onClick={onRetry}>{t.retry}</Button>}>
      {message}
    </Alert>
  );
}
