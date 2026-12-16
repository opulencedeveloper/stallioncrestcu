import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import { ConfirmDialogProps } from "@/types/transfer";

// Before something that can't be taken back (design.md §11). The harmless
// choice has the focus first.
export default function ConfirmDialog({ isOpen, title, body, warning, error, keep, confirm, isLoading, onClose, onConfirm }: ConfirmDialogProps) {
  return (
    <Dialog open={isOpen} onClose={isLoading ? undefined : onClose} aria-labelledby="confirm-title" aria-describedby="confirm-body" slotProps={{ paper: { sx: { m: 2, width: "100%", maxWidth: 480 } } }}>
      <DialogTitle id="confirm-title">{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <DialogContentText id="confirm-body">{body}</DialogContentText>
          {warning && <Alert severity="warning" role="alert">{warning}</Alert>}
          {error && <Alert severity="error" role="alert">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2, gap: 1, flexWrap: "wrap" }}>
        <Button variant="text" onClick={onClose} disabled={isLoading} autoFocus>{keep}</Button>
        <Button variant="contained" color="error" onClick={onConfirm} disabled={isLoading} data-testid="confirm">{confirm}</Button>
      </DialogActions>
    </Dialog>
  );
}
