import { ReturnCode } from "../external-transfer/enum";
import { ILinkedAnswer } from "./interface";

// How the other bank answers every transfer of a kind, by the bank and the
// last 4 of the account number (D100). Any other number works. They never
// leave the server; README.md lists them.
export const LINKED_ANSWERS: Record<string, Record<string, ILinkedAnswer>> = {
  // Doesn't take money.
  tarnwick: { "9083": { send: ReturnCode.NoAccount } },
  // Never has enough money.
  ferrowmere: { "1174": { bring: ReturnCode.NotEnoughMoney } },
  // Closed.
  osterfell: { "5508": { send: ReturnCode.AccountClosed, bring: ReturnCode.AccountClosed } },
};
