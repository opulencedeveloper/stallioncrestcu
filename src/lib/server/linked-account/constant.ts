import { ReturnCode } from "../external-transfer/enum";
import { ILinkedAnswer } from "./interface";

// How the other bank answers every transfer of a kind, by the last 4 of the
// account number, at any bank (owner, 2026-12-25; before, D100 tied them to
// three invented banks). Any other number works. They never leave the
// server; README.md lists them.
export const LINKED_ANSWERS: Record<string, ILinkedAnswer> = {
  // Doesn't take money.
  "9083": { send: ReturnCode.NoAccount },
  // Never has enough money.
  "1174": { bring: ReturnCode.NotEnoughMoney },
  // Closed.
  "5508": { send: ReturnCode.AccountClosed, bring: ReturnCode.AccountClosed },
};
