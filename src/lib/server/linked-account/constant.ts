import { ReturnCode } from "../external-transfer/enum";
import { ISampleBank } from "./interface";

const MASK = "••••";

// Invented banks with invented accounts (D51): the only ones that can be
// linked. The names were searched for first: none belongs to a real bank or
// credit union. `send` and `bring` are how the other bank answers every
// transfer of that kind. They never leave the server; README.md lists them.
export const SAMPLE_BANKS: ISampleBank[] = [
  {
    id: "larkmoor",
    name: "Larkmoor Bank",
    accounts: [
      { id: "larkmoor-everyday-checking", name: "Everyday Checking", maskedNumber: `${MASK}4021` },
      { id: "larkmoor-easy-savings", name: "Easy Savings", maskedNumber: `${MASK}4038` },
      { id: "larkmoor-joint-checking", name: "Joint Checking", maskedNumber: `${MASK}4055` },
    ],
  },
  {
    id: "tarnwick",
    name: "Tarnwick Bank",
    accounts: [
      { id: "tarnwick-daily-checking", name: "Daily Checking", maskedNumber: `${MASK}9075` },
      // Doesn't take money.
      { id: "tarnwick-passbook-savings", name: "Passbook Savings", maskedNumber: `${MASK}9083`, send: ReturnCode.NoAccount },
    ],
  },
  {
    id: "ferrowmere",
    name: "Ferrowmere Bank",
    accounts: [
      // Never has enough money.
      { id: "ferrowmere-everyday-checking", name: "Everyday Checking", maskedNumber: `${MASK}1174`, bring: ReturnCode.NotEnoughMoney },
      { id: "ferrowmere-rainy-day-savings", name: "Rainy Day Savings", maskedNumber: `${MASK}1192` },
    ],
  },
  {
    id: "osterfell",
    name: "Osterfell Bank",
    accounts: [
      // Closed.
      { id: "osterfell-basic-checking", name: "Basic Checking", maskedNumber: `${MASK}5508`, send: ReturnCode.AccountClosed, bring: ReturnCode.AccountClosed },
      { id: "osterfell-basic-savings", name: "Basic Savings", maskedNumber: `${MASK}5516` },
    ],
  },
  {
    id: "brindlecove",
    name: "Brindlecove Bank",
    accounts: [
      { id: "brindlecove-simple-checking", name: "Simple Checking", maskedNumber: `${MASK}6630` },
      { id: "brindlecove-holiday-savings", name: "Holiday Savings", maskedNumber: `${MASK}6647` },
      { id: "brindlecove-student-checking", name: "Student Checking", maskedNumber: `${MASK}6662` },
    ],
  },
];
