"use client";

import TextField, { TextFieldProps } from "@mui/material/TextField";
import { FocusEvent } from "react";

type NoteFieldProps = Omit<TextFieldProps, "multiline" | "slotProps" | "minRows"> & {
  maxLength: number;
  testId: string;
  minRows?: number;
};

// Focus on a multi-line field shows only its cursor line (Chromium): the
// rest of its frame could stay under the footer line or the bottom bars on
// a phone. Show the whole frame; scroll-padding on html keeps it clear of
// the sticky bars (Phase 6A, the hold note; shared since Phase 6B task 1b).
function showWholeField(event: FocusEvent<HTMLTextAreaElement | HTMLInputElement>) {
  const frame = event.currentTarget.closest(".MuiOutlinedInput-root");
  requestAnimationFrame(() => frame?.scrollIntoView({ block: "nearest" }));
}

// The one multi-line text field of the app: every note and description is
// one of these (a unit test refuses any other multi-line field).
export default function NoteField({ maxLength, testId, minRows = 2, ...props }: NoteFieldProps) {
  return <TextField {...props} multiline minRows={minRows} slotProps={{ htmlInput: { maxLength, "data-testid": testId, onFocus: showWholeField } }} />;
}
