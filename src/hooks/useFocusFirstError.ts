"use client";

import { useEffect, useRef } from "react";

// A refused form moves focus to its first field with an error (design.md
// §11), whose error text is its description, so it is read out once.
// `errors` must be a new object for every refusal, and only then.
export function useFocusFirstError<T extends HTMLElement = HTMLFormElement>(errors: object) {
  const form = useRef<T>(null);
  useEffect(() => {
    if (!Object.values(errors).some(Boolean)) return;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);
  return form;
}
