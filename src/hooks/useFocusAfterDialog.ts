import { RefObject, useEffect } from "react";

// Moves focus to the answer to what was confirmed in a dialog. In an effect
// on purpose, the only one that does this: the dialog holds the focus until
// its own effects end and then gives it back to the button that opened it,
// so a layout effect is too early. Until then nobody can have tabbed on.
export function useFocusAfterDialog(target: RefObject<HTMLElement | null>, answer: unknown) {
  useEffect(() => {
    if (answer) target.current?.focus();
  }, [target, answer]);
}
