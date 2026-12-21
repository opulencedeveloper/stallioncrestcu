"use client";

import VisibilityOffRounded from "@mui/icons-material/VisibilityOffRounded";
import VisibilityRounded from "@mui/icons-material/VisibilityRounded";
import IconButton from "@mui/material/IconButton";
import InputAdornment from "@mui/material/InputAdornment";
import TextField from "@mui/material/TextField";
import { ChangeEvent, useLayoutEffect, useRef, useState } from "react";
import { identityContent as t } from "@/resources/membership";
import { SsnFieldProps } from "@/types/member";
import { formatSsnAt } from "@/utils/ssn";

// The Social Security number (design.md §14.1). A text field that shows dots,
// not a password field, so no browser offers to save it as a password; it has
// no name a browser would fill in. What it accepts is in src/utils/ssn.ts.
export default function SsnField({ id, value, error, onChange }: SsnFieldProps) {
  const [isShown, setIsShown] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);
  // Redraws also when the dashes put the same text back.
  const [, setTyped] = useState(0);

  // React puts the caret at the end when the dashes change the text.
  useLayoutEffect(() => {
    if (caret.current === null) return;
    input.current?.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  const onType = ({ target }: ChangeEvent<HTMLInputElement>) => {
    const at = target.selectionStart ?? target.value.length;
    const next = formatSsnAt(target.value, at);
    // A tenth digit changes nothing: the caret goes back before it.
    caret.current = next ? next.caret : Math.max(0, at - 1);
    setTyped((count) => count + 1);
    if (next) onChange(next.value);
  };

  return (
    <TextField
      id={id}
      label={t.ssn}
      value={value}
      onChange={onType}
      error={Boolean(error)}
      helperText={error ?? t.ssnHelp}
      required
      fullWidth
      inputRef={input}
      slotProps={{
        htmlInput: { inputMode: "numeric", autoComplete: "off", autoCorrect: "off", spellCheck: false, "data-1p-ignore": "", "data-lpignore": "true" },
        input: {
          sx: isShown ? undefined : { "& input": { WebkitTextSecurity: "disc" } },
          endAdornment: (
            <InputAdornment position="end">
              <IconButton aria-label={isShown ? t.hideSsn : t.showSsn} aria-pressed={isShown} onClick={() => setIsShown((shown) => !shown)} edge="end">
                {isShown ? <VisibilityOffRounded /> : <VisibilityRounded />}
              </IconButton>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}
