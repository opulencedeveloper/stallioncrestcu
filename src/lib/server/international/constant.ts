import { ReturnCode } from "../external-transfer/enum";
import { IForeignCountry } from "./interface";

// Where money can be sent abroad (owner, 2026-12-25): each country with its
// currency and its IBAN length, or null for a country without IBANs (China),
// whose recipients give an account number. The rate is what one
// US dollar buys, in millionths, fixed: no rate is fetched from anywhere.
export const FOREIGN_COUNTRIES: IForeignCountry[] = [
  { code: "GB", name: "United Kingdom", currency: "GBP", ibanLength: 22, rateMicros: 790_000 },
  { code: "DE", name: "Germany", currency: "EUR", ibanLength: 22, rateMicros: 920_000 },
  { code: "FR", name: "France", currency: "EUR", ibanLength: 27, rateMicros: 920_000 },
  { code: "ES", name: "Spain", currency: "EUR", ibanLength: 24, rateMicros: 920_000 },
  { code: "IE", name: "Ireland", currency: "EUR", ibanLength: 22, rateMicros: 920_000 },
  { code: "NL", name: "Netherlands", currency: "EUR", ibanLength: 18, rateMicros: 920_000 },
  { code: "CH", name: "Switzerland", currency: "CHF", ibanLength: 21, rateMicros: 880_000 },
  { code: "PL", name: "Poland", currency: "PLN", ibanLength: 28, rateMicros: 3_950_000 },
  { code: "AE", name: "United Arab Emirates", currency: "AED", ibanLength: 23, rateMicros: 3_672_500 },
  { code: "BR", name: "Brazil", currency: "BRL", ibanLength: 29, rateMicros: 5_450_000 },
  { code: "CN", name: "China", currency: "CNY", ibanLength: null, rateMicros: 7_200_000 },
];

// How the bank abroad answers, by the last 4 of the IBAN or account number (README.md), like
// accounts at other banks here. Any other IBAN works.
export const FOREIGN_ANSWERS: Record<string, ReturnCode> = {
  "9083": ReturnCode.NoAccount,
  "5508": ReturnCode.AccountClosed,
};
