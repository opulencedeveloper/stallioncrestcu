"use client";

import { useLayoutEffect, useRef } from "react";

// A refused form moves focus to its first field with an error (design.md
// §11), whose error text is its description, so it is read out once. In a
// group of choices (data-invalid, ChoiceField) that is the chosen one, or the
// first. `errors` must be a new object for every refusal, and only then.
export function useFocusFirstError<T extends HTMLElement = HTMLFormElement>(errors: object) {
  const form = useRef<T>(null);
  useLayoutEffect(() => {
    if (!Object.values(errors).some(Boolean)) return;
    const first = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]');
    const inside = first?.dataset.invalid ? (first.querySelector<HTMLElement>("input:checked") ?? first.querySelector<HTMLElement>("input")) : null;
    (inside ?? first)?.focus();
  }, [errors]);
  return form;
}
