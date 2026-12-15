"use client";

import Box from "@mui/material/Box";
import FormHelperText from "@mui/material/FormHelperText";
import OutlinedInput from "@mui/material/OutlinedInput";
import Typography from "@mui/material/Typography";
import { ClipboardEvent, KeyboardEvent, useRef } from "react";
import { AUTH_RULES } from "@/constants/auth";
import { mfaContent as t } from "@/resources/auth";
import { CodeInputProps } from "@/types/security";

const LENGTH = AUTH_RULES.CODE_LENGTH;
const digitsOf = (text: string) => text.replace(/\D/g, "");

// Six single-digit inputs (design.md §8). Typing moves on, Backspace moves
// back, the arrow keys work, and a pasted or autofilled code fills them all.
export default function CodeInput({ id, label, digits, onChange, error, autoFocus }: CodeInputProps) {
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  const focus = (index: number) => inputs.current[Math.max(0, Math.min(LENGTH - 1, index))]?.focus();

  const fill = (from: number, text: string) => {
    // A whole code starts at the first input, wherever it was pasted.
    const start = text.length >= LENGTH ? 0 : from;
    const next = [...digits];
    [...text].slice(0, LENGTH - start).forEach((digit, i) => (next[start + i] = digit));
    onChange(next);
    focus(start + text.length);
  };

  const onType = (index: number, raw: string) => {
    let typed = digitsOf(raw);
    // Typing into a filled input gives both digits: keep the new one.
    if (typed.length === 2 && digits[index]) typed = typed.replace(digits[index], "");
    if (typed) fill(index, typed);
    else onChange(digits.map((digit, i) => (i === index ? "" : digit)));
  };

  const onKeyDown = (index: number, event: KeyboardEvent) => {
    if (event.key === "Backspace" && !digits[index] && index > 0) {
      event.preventDefault();
      onChange(digits.map((digit, i) => (i === index - 1 ? "" : digit)));
      focus(index - 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focus(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focus(index + 1);
    }
  };

  const onPaste = (index: number, event: ClipboardEvent) => {
    event.preventDefault();
    const pasted = digitsOf(event.clipboardData.getData("text"));
    if (pasted) fill(index, pasted.slice(0, LENGTH));
  };

  return (
    <Box role="group" aria-labelledby={`${id}-label`} aria-describedby={error ? `${id}-error` : undefined}>
      <Typography id={`${id}-label`} variant="subtitle2" sx={{ mb: 1 }}>
        {label}
      </Typography>
      {/* 48 px each, even at 320 px wide: only the gaps shrink. */}
      <Box sx={{ display: "flex", columnGap: "clamp(0px, calc((100% - 288px) / 5), 12px)" }}>
        {digits.map((digit, index) => (
          <OutlinedInput
            key={index}
            id={`${id}-${index + 1}`}
            value={digit}
            error={Boolean(error)}
            autoFocus={autoFocus && index === 0}
            inputRef={(element: HTMLInputElement | null) => {
              inputs.current[index] = element;
            }}
            onChange={(event) => onType(index, event.target.value)}
            onKeyDown={(event) => onKeyDown(index, event)}
            onPaste={(event) => onPaste(index, event)}
            onFocus={(event) => event.target.select()}
            sx={{ width: 48, flex: "none" }}
            inputProps={{
              "aria-label": t.digit(index + 1, LENGTH),
              inputMode: "numeric",
              pattern: "[0-9]*",
              autoComplete: index === 0 ? "one-time-code" : "off",
              style: { textAlign: "center", padding: 0, height: 56, fontSize: "1.25rem" },
            }}
          />
        ))}
      </Box>
      {error && (
        <FormHelperText id={`${id}-error`} error>
          {error}
        </FormHelperText>
      )}
    </Box>
  );
}
