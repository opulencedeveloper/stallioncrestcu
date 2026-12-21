import { randomUUID } from "node:crypto";
import { DELETE as removeLinked, PUT as renameLinked } from "@/app/api/v1/linked-accounts/[id]/route";
import { GET as bankList } from "@/app/api/v1/linked-accounts/banks/route";
import { GET as linkedList, POST as linkRoute } from "@/app/api/v1/linked-accounts/route";
import { POST as cancelRoute } from "@/app/api/v1/transfers/[reference]/cancel/route";
import { GET as detailRoute } from "@/app/api/v1/transfers/[reference]/route";
import { POST as externalRoute } from "@/app/api/v1/transfers/external/route";
import { GET as scheduleRoute } from "@/app/api/v1/transfers/external/schedule/route";
import { GET as transferList } from "@/app/api/v1/transfers/route";
import Account from "@/lib/server/account/entity";
import { GlCode } from "@/lib/server/account/enum";
import config from "@/lib/server/config";
import { clock } from "@/lib/server/clock/service";
import { IExternalScheduleDto } from "@/lib/server/external-transfer/interface";
import { JobName, JobTrigger } from "@/lib/server/job/enum";
import { jobService } from "@/lib/server/job/service";
import type { ILinkedAccountDto, ILinkBankDto } from "@/lib/server/linked-account/interface";
import { Transfer } from "@/lib/server/transfer/entity";
import { TransferKind } from "@/lib/server/transfer/enum";
import type { ITransferPageDto, ITransferRecordDto } from "@/lib/server/transfer/interface";
import { businessCalendar } from "@/lib/server/utils/business-calendar";
import { calendarDate } from "@/lib/server/utils/calendar-date";
import { call, type CallOptions } from "./http";
import { account } from "./ledger";
import type { Payer, Refused } from "./transfers";

export const { ExternalOut: OUT, ExternalIn: IN } = TransferKind;

// Accounts at the invented banks: the bank, the account number and its type.
// Which gives which result is in README.md.
export type Sample = readonly [bank: string, number: string, type: "checking" | "savings"];
export const WORKS: Sample = ["larkmoor", "990012344021", "checking"];
export const NO_ACCOUNT: Sample = ["tarnwick", "990000009083", "savings"]; // R03 when money is sent
export const NO_MONEY: Sample = ["ferrowmere", "990000001174", "checking"]; // R01 when money is brought
export const CLOSED: Sample = ["osterfell", "990000005508", "checking"]; // R02 both ways
export const routingOf = (bank: string) => config.linkedAccounts.banks.find(({ id }) => id === bank)!.routingNumber;

type Extra = Partial<CallOptions> & { key?: string | null };
const as = (who: Payer) => ({ jar: who.jar, ip: who.ip });

export async function link(who: Payer, [bank, accountNumber, type]: Sample = WORKS, body: object = {}, extra: Partial<CallOptions> = {}) {
  const answer = await call(linkRoute, "/api/v1/linked-accounts", { method: "POST", body: { routingNumber: routingOf(bank), accountNumber, type, ...body }, ...as(who), ...extra });
  return { ...answer, linked: (answer.body.data as { linkedAccount?: ILinkedAccountDto } | null)?.linkedAccount as ILinkedAccountDto };
}
export const linkedOf = async (who: Payer) => ((await call(linkedList, "/api/v1/linked-accounts", as(who))).body.data as { linkedAccounts: ILinkedAccountDto[] }).linkedAccounts;
export const banksFor = async (who: Payer) => ((await call(bankList, "/api/v1/linked-accounts/banks", as(who))).body.data as { banks: ILinkBankDto[] }).banks;
export const rename = (who: Payer, id: string, body: unknown, extra: Partial<CallOptions> = {}) =>
  call(renameLinked, `/api/v1/linked-accounts/${id}`, { method: "PUT", body, params: { id }, ...as(who), ...extra });
export const unlink = (who: Payer, id: string, extra: Partial<CallOptions> = {}) =>
  call(removeLinked, `/api/v1/linked-accounts/${id}`, { method: "DELETE", params: { id }, ...as(who), ...extra });

const answerOf = async (request: Promise<{ status: number; body: { description: string; data: unknown }; res: Response }>) => {
  const answer = await request;
  const data = answer.body.data as ({ transfer?: ITransferRecordDto } & Refused) | null;
  return { ...answer, transfer: data?.transfer as ITransferRecordDto, refused: data as Refused };
};

export const submit = (who: Payer, kind: unknown, linkedAccountId: unknown, amountCents: unknown, { key = randomUUID(), headers, from = who.checking.publicId, body = {}, ...extra }: Extra & { from?: unknown; body?: object } = {}) =>
  answerOf(
    call(externalRoute, "/api/v1/transfers/external", {
      method: "POST",
      body: { kind, accountId: from, linkedAccountId, amountCents, ...body },
      headers: { ...(key !== null && { "idempotency-key": key }), ...headers },
      ...as(who),
      ...extra,
    }),
  );

export const cancel = (who: Payer, reference: string, { key = randomUUID(), headers, ...extra }: Extra = {}) =>
  answerOf(
    call(cancelRoute, `/api/v1/transfers/${reference}/cancel`, {
      method: "POST",
      body: {},
      params: { reference },
      headers: { ...(key !== null && { "idempotency-key": key }), ...headers },
      ...as(who),
      ...extra,
    }),
  );

export const scheduleFor = async (who: Payer) => (await call(scheduleRoute, "/api/v1/transfers/external/schedule", as(who))).body.data as IExternalScheduleDto;
export const transfersOf = async (who: Payer, query = "") => (await call(transferList, `/api/v1/transfers${query}`, as(who))).body.data as ITransferPageDto;
export const detailsOf = async (who: Payer, reference: string) =>
  (await call(detailRoute, `/api/v1/transfers/${reference}`, { params: { reference }, ...as(who) })).body.data as ITransferRecordDto;
export const stored = async (reference: string) => (await Transfer.findOne({ reference }).lean())!;

// ── Time ────────────────────────────────────────────────────────────────
// Tests run on any day: they start on the first Monday ahead that is
// followed by two weeks without a holiday.
export function plainMonday() {
  for (let date = calendarDate.addDays(calendarDate.of(new Date()), 1); ; date = calendarDate.addDays(date, 1)) {
    if (calendarDate.weekday(date) === 1 && businessCalendar.after(date, 10) === calendarDate.addDays(date, 14) && businessCalendar.isBusinessDay(date)) return date;
  }
}

// That New York day at that hour and minute.
export const at = (date: string, hour = 10, minute = 0) => new Date(calendarDate.momentOf(date, hour).getTime() + minute * 60_000);
export const goTo = (date: string, hour = 10, minute = 0) => clock.moveTo(at(date, hour, minute));
// The jobs that move transfers (Phases 4A and 4B). The month jobs of Phase
// 5A (interest and the fee) depend on the calendar day a test runs, so a
// test about transfers leaves them out; their own tests run them on dates
// they choose.
export const TRANSFER_JOBS = [JobName.Schedules, JobName.AchCutoff, JobName.AchSettlement, JobName.AchReturns, JobName.HoldRelease];
export const runJobs = (jobs: JobName[] = TRANSFER_JOBS) => jobService.run(jobs, JobTrigger.Script);

// One run right after the cut-off, and one in the morning of each of the
// transfer's other days.
export async function runThrough(reference: string, until: "cutoff" | "settled" | "returned" | "available") {
  const { businessDate, settlesOn, returnsOn, availableOn } = await stored(reference);
  const days = [[businessDate!, 16], [settlesOn!, 6], [returnsOn!, 6], [availableOn ?? businessCalendar.after(settlesOn!, 2), 6]] as const;
  const last = { cutoff: 0, settled: 1, returned: 2, available: 3 }[until];
  for (const [date, hour] of days.slice(0, last + 1)) {
    if (clock.now() < at(date, hour)) await goTo(date, hour);
    const results = await runJobs();
    if (results.some(({ failed }) => failed)) throw new Error(`A job failed on ${date}`);
  }
}

export const glBalance = async (code: GlCode) => (await Account.findOne({ glCode: code }).lean())?.balanceCents ?? 0;
export const clearing = async () => ({ ach: await glBalance(GlCode.AchClearing), outside: await glBalance(GlCode.ExternalSettlement) });

export async function money(accountId: string) {
  const { balanceCents, holdsCents } = await account(accountId);
  return { balanceCents, holdsCents, availableCents: balanceCents - holdsCents };
}
