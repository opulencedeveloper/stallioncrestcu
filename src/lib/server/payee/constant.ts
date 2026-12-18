import { ReturnCode } from "../external-transfer/enum";
import { BillerCategory } from "./enum";
import { IBiller } from "./interface";

const MASK = "••••";
const account = (last4: string, result?: ReturnCode) => ({ id: last4, maskedNumber: `${MASK}${last4}`, ...(result && { result }) });

// Invented billers with invented accounts (D52): the only payees there are.
// Each name was searched on the web first and belongs to no real company
// (Phase 4B report). `result` is how a payment there always ends; nothing
// means delivered. It never leaves the server; README.md lists it.
export const BILLERS: IBiller[] = [
  { id: "velmorra-electric", name: "Velmorra Electric", category: BillerCategory.Electricity, accounts: [account("4410"), account("4427")] },
  { id: "tolvane-water", name: "Tolvane Water", category: BillerCategory.Water, accounts: [account("2093")] },
  // ••••3304: no such account there, found only after delivery.
  { id: "corvaline-mobile", name: "Corvaline Mobile", category: BillerCategory.Phone, accounts: [account("3304", ReturnCode.NoAccount), account("3311")] },
  { id: "brackenlit-fiber", name: "Brackenlit Fiber", category: BillerCategory.Internet, accounts: [account("7731"), account("7748")] },
  // ••••5512: closed.
  { id: "ombrevale-card-services", name: "Ombrevale Card Services", category: BillerCategory.CreditCard, accounts: [account("5512", ReturnCode.AccountClosed), account("5529")] },
  { id: "kestlemere-insurance", name: "Kestlemere Insurance", category: BillerCategory.Insurance, accounts: [account("8806")] },
  { id: "wrenholt-court-apartments", name: "Wrenholt Court Apartments", category: BillerCategory.Rent, accounts: [account("1162")] },
];
