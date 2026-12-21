"use client";

import Alert from "@mui/material/Alert";
import { ReactNode, useId, useLayoutEffect, useRef } from "react";

interface Props {
  children: ReactNode;
  testId?: string;
}

// Why a form was refused as a whole, above it. It takes the focus when it
// appears, so it is announced by that and by nothing else: with role="alert"
// as well, screen readers would say it twice.
export default function FocusedError({ children, testId }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const textId = useId();
  useLayoutEffect(() => ref.current?.focus(), []);
  return (
    <Alert ref={ref} severity="error" role="group" aria-labelledby={textId} tabIndex={-1} data-testid={testId} sx={{ mb: 3 }}>
      <span id={textId}>{children}</span>
    </Alert>
  );
}
