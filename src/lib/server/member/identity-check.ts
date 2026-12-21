import { Citizenship } from "./enum";

// The credit union's own identity check (D96), by fixed rules on this
// server: no agency, bureau or outside service is asked. README.md lists
// the rules; nobody using the app is told them.
const FAILING_LAST4 = "9001";

export function passesIdentityCheck({ citizenship, last4 }: { citizenship: Citizenship; last4: string }): boolean {
  return citizenship !== Citizenship.Neither && last4 !== FAILING_LAST4;
}
