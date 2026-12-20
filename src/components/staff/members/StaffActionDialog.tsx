"use client";

import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogContentText from "@mui/material/DialogContentText";
import DialogTitle from "@mui/material/DialogTitle";
import Stack from "@mui/material/Stack";
import TextField from "@mui/material/TextField";
import { useRef, useState } from "react";
import NoteField from "@/components/shared/NoteField";
import { IDEMPOTENCY_HEADER } from "@/constants/transfers";
import { useHttp } from "@/hooks/useHttp";
import { staffMemberContent as t } from "@/resources/staff-members";
import { StaffActionDialogProps } from "@/types/staff";

const OTHER = "other";
// Refusals that mean it was already so (a hold that has ended, D70).
const NOTHING_CHANGED = ["hold_not_active"];
// Matches config.staff.holds.maxNoteLength.
const MAX_NOTE_LENGTH = 500;

// Release, lock, unlock and sign out of all devices (design.md §7, Phase
// 6A): one sentence of exactly what happens, a reason and a note (needed
// for Other). The harmless answer has the focus first. One key per action:
// kept when the answer was lost, so trying again can't do it twice; a
// double press sends once.
export default function StaffActionDialog({ isOpen, title, body, lines, confirm, reasons, noteLabel, noteHelp, url, fields, testId, withNote = true, onDone, onClose }: StaffActionDialogProps) {
  const { isLoading, error, setError, sendHttpRequest } = useHttp();
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  // Mounted for one action only, so each opening starts empty with a new
  // key.
  const key = useRef(crypto.randomUUID());
  const isBusy = useRef(false);

  const send = async () => {
    if (isBusy.current) return;
    const missingReason = reasons !== null && !reason;
    const missingNote = reason === OTHER && !note.trim();
    setReasonError(missingReason ? t.chooseReason : null);
    setNoteError(missingNote ? t.noteNeeded : null);
    if (missingReason || missingNote) {
      document.getElementById(missingReason ? "action-reason" : "action-note")?.focus();
      return;
    }
    isBusy.current = true;
    try {
      await sendHttpRequest({
        requestConfig: { url, method: "POST", headers: { [IDEMPOTENCY_HEADER]: key.current }, body: { ...fields, ...(reasons !== null && { reason }), ...(withNote && { note: note.trim() || null }) } },
        successRes: (res) => {
          const data = res.data.data as { changed?: boolean } | null;
          onDone(res.data.description, data?.changed !== false);
        },
        noAnswer: () => {
          setError(t.unknown);
          return false;
        },
        errorRes: ({ status, data }) => {
          // Already done by someone else: nothing changed, not a failure.
          if (status === 409 && NOTHING_CHANGED.includes((data.data as { reason?: string } | null)?.reason ?? "")) {
            onDone(data.description, false);
            return false;
          }
          // A definite refusal: the next try is a new request.
          if (status < 500) key.current = crypto.randomUUID();
          else {
            setError(t.unknown);
            return false;
          }
        },
      });
    } finally {
      isBusy.current = false;
    }
  };

  return (
    <Dialog open={isOpen} onClose={isLoading ? undefined : onClose} data-testid={testId} aria-labelledby="action-title" aria-describedby="action-body" slotProps={{ paper: { sx: { m: 2, width: "100%", maxWidth: 520 } } }}>
      <DialogTitle id="action-title">{title}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <DialogContentText id="action-body" data-testid="action-sentence" sx={{ color: "text.primary", overflowWrap: "anywhere" }}>
            {body}
            {lines?.map((line) => (
              <Box component="span" key={line} data-testid="action-line" sx={{ display: "block", mt: 1 }}>
                {line}
              </Box>
            ))}
          </DialogContentText>
          {reasons !== null && (
            <TextField
              id="action-reason"
              label={t.reason}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              error={Boolean(reasonError)}
              helperText={reasonError}
              select
              required
              slotProps={{ inputLabel: { shrink: true }, select: { native: true }, htmlInput: { "data-testid": "action-reason" } }}
            >
              <option value="" disabled>{t.chooseReason}</option>
              {Object.entries(reasons).map(([value, name]) => (
                <option key={value} value={value}>{name}</option>
              ))}
            </TextField>
          )}
          {withNote && (
            <NoteField
              id="action-note"
              label={noteLabel}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              error={Boolean(noteError)}
              helperText={noteError ?? noteHelp ?? t.noteHelp}
              required={reason === OTHER}
              maxLength={MAX_NOTE_LENGTH}
              testId="action-note"
            />
          )}
          {error && <Alert severity="error" role="alert" data-testid="action-error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ p: 2, gap: 1, flexWrap: "wrap" }}>
        <Button variant="text" onClick={onClose} disabled={isLoading} autoFocus>{t.cancel}</Button>
        <Button variant="contained" color="error" onClick={send} disabled={isLoading} data-testid="action-confirm">
          {isLoading ? t.working : confirm}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
