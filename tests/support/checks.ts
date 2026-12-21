import { randomUUID } from "node:crypto";
import { POST as approveRoute } from "@/app/api/v1/staff/check-deposits/[id]/approve/route";
import { POST as claimRoute } from "@/app/api/v1/staff/check-deposits/[id]/claim/route";
import { POST as rejectRoute } from "@/app/api/v1/staff/check-deposits/[id]/reject/route";
import { GET as staffDetailRoute } from "@/app/api/v1/staff/check-deposits/[id]/route";
import { GET as queueRoute } from "@/app/api/v1/staff/check-deposits/route";
import { GET as waitingRoute } from "@/app/api/v1/staff/check-deposits/waiting/route";
import { GET as detailRoute } from "@/app/api/v1/check-deposits/[id]/route";
import { GET as checksRoute, POST as makeRoute } from "@/app/api/v1/check-deposits/checks/route";
import { GET as listRoute, POST as submitRoute } from "@/app/api/v1/check-deposits/route";
import type { ICheckDepositDetailsDto, ICheckDepositDto, ICheckDepositPageDto, ICheckDto, IStaffCheckDetailsDto, IStaffCheckQueueDto } from "@/lib/server/check-deposit/interface";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { call, type CallOptions, type CookieJar } from "./http";
import { runJobs } from "./external";
import type { Payer } from "./transfers";

type Extra = Partial<CallOptions> & { key?: string | null };
type Who = { jar: CookieJar; ip?: string };
const as = (who: Who, extra: Partial<CallOptions> = {}): CallOptions => ({ jar: who.jar, ip: who.ip, ...extra });
const data = <T>(answer: { body: { data: unknown } | null }) => (answer.body?.data ?? null) as T | null;

// ----- Member -----

// A check made by the app (D101).
export async function makeCheck(who: Who, amountCents: unknown = 100_00, extra: Partial<CallOptions> & { body?: unknown } = {}) {
  const answer = await call(makeRoute, "/api/v1/check-deposits/checks", { method: "POST", body: { amountCents }, ...as(who, extra) });
  return { ...answer, check: data<{ check: ICheckDto }>(answer)?.check ?? null };
}
export async function checksOf(who: Who, query = "", extra: Partial<CallOptions> = {}) {
  const answer = await call(checksRoute, `/api/v1/check-deposits/checks${query}`, as(who, extra));
  return { ...answer, checks: data<{ checks: ICheckDto[] }>(answer)?.checks ?? [] };
}

const MAX_CENTS = 5_000_00;
// Without a check named, one is made for the amount typed (the most a check
// can be for a larger one).
export async function submitDeposit(who: Payer, amountCents: unknown, { key = randomUUID(), headers, account = who.checking.publicId, check, body = {}, ...extra }: Extra & { account?: unknown; check?: unknown; body?: object } = {}) {
  const checkId = check === undefined ? (await makeCheck(who, typeof amountCents === "number" ? Math.min(Math.max(Math.trunc(amountCents), 1), MAX_CENTS) : undefined)).check!.id : check;
  const answer = await call(submitRoute, "/api/v1/check-deposits", {
    method: "POST",
    body: { accountId: account, amountCents, checkId, ...body },
    headers: { ...(key !== null && { "idempotency-key": key }), ...headers },
    ...as(who),
    ...extra,
  });
  const found = data<{ deposit?: ICheckDepositDto; reason?: string; field?: string; leftTodayCents?: number }>(answer);
  return { ...answer, deposit: found?.deposit ?? null, reason: found?.reason, field: found?.field, key, checkId: String(checkId) };
}

export const depositsOf = async (who: Who) => data<ICheckDepositPageDto>(await call(listRoute, "/api/v1/check-deposits", as(who)))!;
export async function depositOf(who: Who, id: string) {
  const answer = await call(detailRoute, `/api/v1/check-deposits/${id}`, { ...as(who), params: { id } });
  return { ...answer, deposit: data<{ deposit: ICheckDepositDetailsDto }>(answer)?.deposit ?? null };
}

// ----- Staff -----

export const queue = async (staff: Who, query = "") => {
  const answer = await call(queueRoute, `/api/v1/staff/check-deposits${query}`, as(staff));
  return { ...answer, queue: data<IStaffCheckQueueDto>(answer) };
};
export const waitingCount = async (staff: Who) => {
  const answer = await call(waitingRoute, "/api/v1/staff/check-deposits/waiting", as(staff));
  return { ...answer, waiting: data<{ waiting: number }>(answer)?.waiting ?? null };
};
export async function staffDeposit(staff: Who, id: string) {
  const answer = await call(staffDetailRoute, `/api/v1/staff/check-deposits/${id}`, { ...as(staff), params: { id } });
  return { ...answer, deposit: data<{ deposit: IStaffCheckDetailsDto }>(answer)?.deposit ?? null };
}

const decided = (answer: Awaited<ReturnType<typeof call>>) => ({ ...answer, deposit: data<{ deposit?: IStaffCheckDetailsDto }>(answer)?.deposit ?? null, reason: data<{ reason?: string }>(answer)?.reason });
export const claim = async (staff: Who, id: string, extra: Partial<CallOptions> = {}) =>
  decided(await call(claimRoute, `/api/v1/staff/check-deposits/${id}/claim`, { method: "POST", params: { id }, ...as(staff, extra) }));
export const approve = async (staff: Who, id: string, amountCents: unknown, { key = randomUUID(), headers, ...extra }: Extra = {}) =>
  decided(
    await call(approveRoute, `/api/v1/staff/check-deposits/${id}/approve`, {
      method: "POST",
      body: { amountCents },
      params: { id },
      headers: { ...(key !== null && { "idempotency-key": key }), ...headers },
      ...as(staff, extra),
    }),
  );
export const reject = async (staff: Who, id: string, body: unknown, extra: Partial<CallOptions> = {}) =>
  decided(await call(rejectRoute, `/api/v1/staff/check-deposits/${id}/reject`, { method: "POST", body, params: { id }, ...as(staff, extra) }));

// Claimed and approved for its own amount.
export async function approveDeposit(staff: Who, id: string, amountCents: number) {
  const claimed = await claim(staff, id);
  if (claimed.status !== 200) throw new Error(`claim refused: ${claimed.reason}`);
  return approve(staff, id, amountCents);
}

export const CHECK_JOBS = [JobName.CheckCollection, JobName.HoldRelease, JobName.UnusedChecks];
export const runCheckJobs = async (jobs = CHECK_JOBS) => {
  await JobLock.deleteMany({});
  return runJobs(jobs);
};
