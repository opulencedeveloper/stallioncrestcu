import { useSyncExternalStore } from "react";

// sessionStorage has no change events within a tab worth following here.
const subscribeNothing = () => () => {};

// A value an earlier page of this tab left in sessionStorage (an email,
// never a secret). Read after hydration, and null on the server, so the
// markup always matches.
export function useStoredValue(key: string): string | null {
  return useSyncExternalStore(
    subscribeNothing,
    () => sessionStorage.getItem(key),
    () => null,
  );
}
