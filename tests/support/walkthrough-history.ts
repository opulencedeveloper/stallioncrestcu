import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import type { PastMember, PastTransfer } from "./history";

export interface WalkthroughHistory {
  // Five finished months, one of them with no activity, several pages of
  // rows, a hold on savings, and awkward text.
  robin: PastMember & { savingsHoldCents: number };
  // The largest amounts the screens are made for.
  max: PastMember;
  // Phase 3: who sends, who gets paid, someone nobody has paid yet, and
  // someone with little in checking.
  jordan: PastMember;
  riley: PastMember;
  casey: PastMember;
  morgan: PastMember;
  // Someone Jordan first paid last month, so only the usual limits apply.
  avery: PastMember;
  // Phase 4A: who links accounts at other banks.
  quinn: PastMember;
  harper: PastMember;
  rowan: PastMember;
  skyler: PastMember;
  emerson: PastMember;
  // Phase 4B: who pays bills, who sets up schedules, who has too little for
  // one, who gets paid, and someone else with a payee and a schedule.
  sloane: PastMember;
  dakota: PastMember;
  tatum: PastMember;
  reese: PastMember;
  ellis: PastMember;
  blake: PastMember;
  paidBefore: { date: string; amountCents: number };
}

const monthsAgo = (count: number) => {
  const [year, month] = calendarDate.today().split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 - count, 1)).toISOString().slice(0, 7);
};
const day = (period: string, date: number) => `${period}-${String(date).padStart(2, "0")}`;

const AWKWARD = ["=1+1", "+15 dollars back", "-5 correction", "@home supplies", 'Book "Ledgers, explained"', "Café Niño, lunch", "100% (a.b*c) [x]"];
const PLAIN = ["Groceries", "Holiday fund", "Car repair", "Rent share", "Emergency fund"];

function robinTransfers(): PastTransfer[] {
  // Rows per month, oldest month first; none in the third one.
  const perMonth = [12, 44, 0, 9, 7];
  const transfers = perMonth.flatMap((rows, index) =>
    Array.from({ length: rows }, (_, row) => {
      const period = monthsAgo(perMonth.length - index);
      return { period, row, rows };
    }),
  );
  return transfers.map(({ period, row, rows }, index) => ({
    date: day(period, 11 + Math.floor((row * 17) / rows)),
    amountCents: 1_05 + ((index * 7919) % 90_00),
    memo: AWKWARD[index] ?? `${PLAIN[index % PLAIN.length]} ${index + 1}`,
    toChecking: index % 3 === 0,
  }));
}

// The walkthrough's members with a past, created right after the reset:
// before anyone signs up, because dates never go back (D36). Returned as
// JSON for WALKTHROUGH_HISTORY, which phase-2.spec.ts compares pages with.
export function createWalkthroughHistory(): string {
  const person = (firstName: string) => ({ firstName, lastName: "Walkthrough", email: `${firstName.toLowerCase()}.history@example.com`, password: randomUUID() });
  const openedOn = day(monthsAgo(1), 28);
  const history: WalkthroughHistory = {
    robin: { ...person("Robin"), openedOn: day(monthsAgo(5), 10), transfers: robinTransfers(), savingsHoldCents: 125_50 },
    max: {
      ...person("Maxine"),
      openedOn,
      deposits: { checking: 99_999_999_99, savings: 99_999_999_99 },
      transfers: [],
    },
    // Amounts that appear nowhere else, so a leak would be seen.
    jordan: { ...person("Jordan"), openedOn, deposits: { checking: 9_000_00, savings: 30_000_00 }, transfers: [] },
    riley: { ...person("Riley"), openedOn, deposits: { checking: 3_217_43, savings: 4_104_07 }, transfers: [] },
    casey: { ...person("Casey"), openedOn, deposits: { checking: 1_718_29, savings: 2_645_91 }, transfers: [] },
    morgan: { ...person("Morgan"), openedOn, deposits: { checking: 100_00, savings: 300_00 }, transfers: [] },
    avery: { ...person("Avery"), openedOn, deposits: { checking: 2_611_38, savings: 1_377_52 }, transfers: [] },
    quinn: { ...person("Quinn"), openedOn, deposits: { checking: 20_000_00, savings: 500_00 }, transfers: [] },
    harper: { ...person("Harper"), openedOn, deposits: { checking: 100_00, savings: 50_00 }, transfers: [] },
    rowan: { ...person("Rowan"), openedOn, deposits: { checking: 12_000_00, savings: 900_00 }, transfers: [] },
    skyler: { ...person("Skyler"), openedOn, deposits: { checking: 75_00, savings: 25_00 }, transfers: [] },
    emerson: { ...person("Emerson"), openedOn, deposits: { checking: 640_00, savings: 210_00 }, transfers: [] },
    sloane: { ...person("Sloane"), openedOn, deposits: { checking: 15_000_00, savings: 1_000_00 }, transfers: [] },
    dakota: { ...person("Dakota"), openedOn, deposits: { checking: 15_000_00, savings: 3_000_00 }, transfers: [] },
    tatum: { ...person("Tatum"), openedOn, deposits: { checking: 60_00, savings: 40_00 }, transfers: [] },
    reese: { ...person("Reese"), openedOn, deposits: { checking: 1_234_56, savings: 789_01 }, transfers: [] },
    ellis: { ...person("Ellis"), openedOn, deposits: { checking: 2_468_10, savings: 135_79 }, transfers: [] },
    blake: { ...person("Blake"), openedOn, deposits: { checking: 3_690_12, savings: 470_25 }, transfers: [] },
    paidBefore: { date: openedOn, amountCents: 12_00 },
  };
  const json = JSON.stringify(history);
  execFileSync("npm", ["run", "--silent", "db:walkthrough-history"], { stdio: "inherit", env: { ...process.env, WALKTHROUGH_HISTORY: json } });
  return json;
}
