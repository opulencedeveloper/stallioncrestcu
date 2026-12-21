import { StaffHoldReason } from "./enum";
import config from "../config";

// A staff hold's reason as the member reads it (D69): never the staff note.
// Mirrors staffHoldReasonText in src/resources/accounts.ts (a test compares
// them).
export const STAFF_HOLD_REASON_TEXT: Record<StaffHoldReason, string> = {
  [StaffHoldReason.SuspectedFraud]: "Suspected fraud on the account.",
  [StaffHoldReason.LegalOrder]: "A legal order.",
  [StaffHoldReason.AccountReview]: "We're reviewing your account.",
  [StaffHoldReason.DepositReview]: "We're reviewing a deposit.",
  [StaffHoldReason.Other]: `Held by ${config.app.shortName}.`,
};

// "$300.00 of your checking ••••1234 is on hold: we're reviewing your
// account. Until it's released." (E17). Other says no more than "on hold".
export function holdPlacedText(amount: string, accountName: string, reason: StaffHoldReason, until: string) {
  const text = STAFF_HOLD_REASON_TEXT[reason];
  const why = reason === StaffHoldReason.Other ? "." : `: ${text[0].toLowerCase()}${text.slice(1)}`;
  return `${amount} of your ${accountName} is on hold${why} ${until}`;
}
