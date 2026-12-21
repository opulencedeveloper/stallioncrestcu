import { randomUUID } from "node:crypto";
import { POST as approveRoute } from "@/app/api/v1/staff/cash/[id]/approve/route";
import { POST as cancelRoute } from "@/app/api/v1/staff/cash/[id]/cancel/route";
import { POST as rejectRoute } from "@/app/api/v1/staff/cash/[id]/reject/route";
import { GET as oneRoute } from "@/app/api/v1/staff/cash/[id]/route";
import { GET as quoteRoute } from "@/app/api/v1/staff/cash/quote/route";
import { GET as listRoute, POST as postRoute } from "@/app/api/v1/staff/cash/route";
import { CashDirection, CashRefusal, CashStatus } from "@/lib/server/cash/enum";
import { CashRefused } from "@/lib/server/cash/error";
import { cashService } from "@/lib/server/cash/service";
import { StaffRole } from "@/lib/server/staff/enum";
import type { StaffSession } from "@/lib/server/utils/auth";
import { call, type CallOptions, type CookieJar } from "./http";
import { createStaff } from "./security";

export type Who = { jar: CookieJar; ip?: string };
export type Extra = Partial<CallOptions> & { key?: string | null };

const as = (who: Who, extra: Partial<CallOptions> = {}): CallOptions => ({ jar: who.jar, ip: who.ip, ...extra });
const withKey = (key: string | null | undefined, headers: Record<string, string> = {}) => ({ ...(key !== null && { "idempotency-key": key ?? randomUUID() }), ...headers });
type Answer = Awaited<ReturnType<typeof call>>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Data = any;
const read = (answer: Answer) => ({ ...answer, data: (answer.body?.data ?? null) as Data, reason: (answer.body?.data as { reason?: string } | null)?.reason });
const postTo = (route: Parameters<typeof call>[0], path: string, params: Record<string, string> | undefined, who: Who, body: unknown, { key, headers, ...extra }: Extra) =>
  call(route, path, { method: "POST", body, ...(params && { params }), headers: withKey(key, headers), ...as(who, extra) }).then(read);

// ----- Cash at the counter (D104-D110) -----

export const deposit = (member: string, accountId: string, amountCents: number, more: Record<string, unknown> = {}) => ({ member, accountId, direction: "deposit", amountCents, ...more });
export const withdrawal = (member: string, accountId: string, amountCents: number, more: Record<string, unknown> = {}) => ({ member, accountId, direction: "withdrawal", amountCents, idChecked: true, ...more });

export const postCash = (staff: Who, body: unknown, extra: Extra = {}) => postTo(postRoute, "/api/v1/staff/cash", undefined, staff, body, extra);

export const cashList = async (staff: Who, query: Record<string, string> = {}, extra: Partial<CallOptions> = {}) =>
  read(await call(listRoute, `/api/v1/staff/cash?${new URLSearchParams(query)}`, as(staff, extra)));

export const cashQuote = async (staff: Who, query: Record<string, string>, extra: Partial<CallOptions> = {}) =>
  read(await call(quoteRoute, `/api/v1/staff/cash/quote?${new URLSearchParams(query)}`, as(staff, extra)));

export const cashOf = async (staff: Who, id: string, extra: Partial<CallOptions> = {}) => read(await call(oneRoute, `/api/v1/staff/cash/${id}`, { params: { id }, ...as(staff, extra) }));

export const approveCash = (staff: Who, id: string, body: unknown = {}, extra: Extra = {}) => postTo(approveRoute, `/api/v1/staff/cash/${id}/approve`, { id }, staff, body, extra);
export const rejectCash = (staff: Who, id: string, body: unknown = { reason: "not_justified" }, extra: Extra = {}) => postTo(rejectRoute, `/api/v1/staff/cash/${id}/reject`, { id }, staff, body, extra);
export const cancelCash = (staff: Who, id: string, body: unknown = {}, extra: Extra = {}) => postTo(cancelRoute, `/api/v1/staff/cash/${id}/cancel`, { id }, staff, body, extra);

// ----- Service level, for the random sequences -----

let team: { teller: StaffSession; admin: StaffSession; second: StaffSession } | null = null;

// A teller and two Managers, made again after the database was emptied.
async function cashTeam() {
  const { default: Staff } = await import("@/lib/server/staff/entity");
  if (team && (await Staff.exists({ _id: team.teller.staffId }))) return team;
  const session = (staff: { id: string; role: StaffRole }): StaffSession => ({ staffId: staff.id, sessionId: "test", role: staff.role, name: "Casey Placeholder" });
  team = { teller: session(await createStaff(StaffRole.Teller)), admin: session(await createStaff(StaffRole.ComplianceAdmin)), second: session(await createStaff(StaffRole.ComplianceAdmin)) };
  return team;
}

const answers = {
  posted: (data: unknown) => ({ status: 201, body: { data } }),
  pending: (data: unknown) => ({ status: 202, body: { data } }),
};

export type CashOutcome = "posted" | "approved" | "rejected" | "refused";

// The app's own way: a teller posts; at the threshold a Manager approves,
// or (`reject`) rejects. "refused": not enough available or over a limit,
// nothing moved.
export async function cashAsStaff(memberPublicId: string, accountPublicId: string, direction: CashDirection, amountCents: number, reject = false): Promise<CashOutcome> {
  const { teller, admin } = await cashTeam();
  try {
    const { answer } = await cashService.post(teller, { member: memberPublicId, accountId: accountPublicId, direction, amountCents, ...(direction === CashDirection.Withdrawal && { idChecked: true }) }, randomUUID(), answers);
    const request = (answer.body as { data: { request: { id: string; status: CashStatus } } }).data.request;
    if (request.status !== CashStatus.Pending) return "posted";
    if (reject) {
      await cashService.reject(admin, request.id, { reason: "not_justified" as never }, randomUUID(), answers.posted);
      return "rejected";
    }
    try {
      await cashService.approve(admin, request.id, {}, randomUUID(), answers.posted);
      return "approved";
    } catch (error) {
      await cashService.cancel(teller, request.id, randomUUID(), answers.posted);
      throw error;
    }
  } catch (error) {
    if (error instanceof CashRefused && [CashRefusal.InsufficientFunds, CashRefusal.OverDailyLimit].includes(error.reason)) return "refused";
    throw error;
  }
}

export const cashTeamSessions = cashTeam;
