import { randomUUID } from "node:crypto";
import { GET as approvalRoute } from "@/app/api/v1/staff/reversals/[id]/route";
import { POST as approveRoute } from "@/app/api/v1/staff/reversals/[id]/approve/route";
import { POST as cancelRoute } from "@/app/api/v1/staff/reversals/[id]/cancel/route";
import { POST as rejectRoute } from "@/app/api/v1/staff/reversals/[id]/reject/route";
import { GET as quoteRoute } from "@/app/api/v1/staff/reversals/quote/route";
import { GET as listRoute, POST as requestRoute } from "@/app/api/v1/staff/reversals/route";
import { GET as memberDisputeRoute } from "@/app/api/v1/disputes/[id]/route";
import { POST as withdrawRoute } from "@/app/api/v1/disputes/[id]/withdraw/route";
import { GET as disputeQuoteRoute } from "@/app/api/v1/disputes/quote/route";
import { GET as memberDisputesRoute, POST as submitRoute } from "@/app/api/v1/disputes/route";
import { POST as creditRoute } from "@/app/api/v1/staff/disputes/[id]/provisional-credit/route";
import { POST as resolveRoute } from "@/app/api/v1/staff/disputes/[id]/resolve/route";
import { GET as staffDisputeRoute } from "@/app/api/v1/staff/disputes/[id]/route";
import { GET as queueRoute } from "@/app/api/v1/staff/disputes/route";
import { Journal } from "@/lib/server/ledger/entity";
import { StaffRole } from "@/lib/server/staff/enum";
import { ReversalRefusal, ReversalStatus } from "@/lib/server/reversal/enum";
import { ReversalRefused } from "@/lib/server/reversal/error";
import { reversalService } from "@/lib/server/reversal/service";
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

// ----- Staff reversals (D75) -----

export const referenceOf = async (journalId: string) => (await Journal.findById(journalId, { reference: 1 }).lean())!.reference;

export const quoteReversal = async (staff: Who, reference: string, extra: Partial<CallOptions> = {}) =>
  read(await call(quoteRoute, `/api/v1/staff/reversals/quote?${new URLSearchParams({ reference })}`, as(staff, extra)));

export const requestReversal = (staff: Who, body: unknown, extra: Extra = {}) => postTo(requestRoute, "/api/v1/staff/reversals", undefined, staff, body, extra);

export const reversals = async (staff: Who, query: Record<string, string> = {}, extra: Partial<CallOptions> = {}) =>
  read(await call(listRoute, `/api/v1/staff/reversals?${new URLSearchParams(query)}`, as(staff, extra)));

export const reversalOf = async (staff: Who, id: string, extra: Partial<CallOptions> = {}) =>
  read(await call(approvalRoute, `/api/v1/staff/reversals/${id}`, { params: { id }, ...as(staff, extra) }));

export const approveReversal = (staff: Who, id: string, body: unknown = {}, extra: Extra = {}) => postTo(approveRoute, `/api/v1/staff/reversals/${id}/approve`, { id }, staff, body, extra);
export const rejectReversal = (staff: Who, id: string, body: unknown = { reason: "not_justified" }, extra: Extra = {}) =>
  postTo(rejectRoute, `/api/v1/staff/reversals/${id}/reject`, { id }, staff, body, extra);
export const cancelReversal = (staff: Who, id: string, body: unknown = {}, extra: Extra = {}) => postTo(cancelRoute, `/api/v1/staff/reversals/${id}/cancel`, { id }, staff, body, extra);

// ----- Member disputes (D76) and staff resolution (D77) -----

export const quoteDispute = async (member: Who, accountId: string, reference: string, extra: Partial<CallOptions> = {}) =>
  read(await call(disputeQuoteRoute, `/api/v1/disputes/quote?${new URLSearchParams({ accountId, reference })}`, as(member, extra)));

export const submitDispute = (member: Who, body: unknown, extra: Extra = {}) => postTo(submitRoute, "/api/v1/disputes", undefined, member, body, extra);
export const myDisputes = async (member: Who, extra: Partial<CallOptions> = {}) => read(await call(memberDisputesRoute, "/api/v1/disputes", as(member, extra)));
export const myDispute = async (member: Who, id: string, extra: Partial<CallOptions> = {}) => read(await call(memberDisputeRoute, `/api/v1/disputes/${id}`, { params: { id }, ...as(member, extra) }));
export const withdrawDispute = (member: Who, id: string, body: unknown = {}, extra: Extra = {}) => postTo(withdrawRoute, `/api/v1/disputes/${id}/withdraw`, { id }, member, body, extra);

export const disputeQueue = async (staff: Who, query: Record<string, string> = {}, extra: Partial<CallOptions> = {}) =>
  read(await call(queueRoute, `/api/v1/staff/disputes?${new URLSearchParams(query)}`, as(staff, extra)));
export const staffDispute = async (staff: Who, id: string, extra: Partial<CallOptions> = {}) => read(await call(staffDisputeRoute, `/api/v1/staff/disputes/${id}`, { params: { id }, ...as(staff, extra) }));
export const creditDispute = (staff: Who, id: string, body: unknown = { reason: "investigation_ongoing" }, extra: Extra = {}) =>
  postTo(creditRoute, `/api/v1/staff/disputes/${id}/provisional-credit`, { id }, staff, body, extra);
export const resolveDispute = (staff: Who, id: string, body: unknown, extra: Extra = {}) => postTo(resolveRoute, `/api/v1/staff/disputes/${id}/resolve`, { id }, staff, body, extra);
export const forMember = { outcome: "member", reason: "claim_confirmed" };
export const forCreditUnion = { outcome: "credit_union", reason: "no_error_found" };

// ----- Service level, for the random sequences -----

let team: { teller: StaffSession; admin: StaffSession } | null = null;

// A teller and a compliance_admin, made again after the database was
// emptied for the next test.
async function staffTeam(): Promise<{ teller: StaffSession; admin: StaffSession }> {
  const { default: Staff } = await import("@/lib/server/staff/entity");
  if (team && (await Staff.exists({ _id: team.teller.staffId }))) return team;
  const session = (staff: { id: string; role: StaffRole }): StaffSession => ({ staffId: staff.id, sessionId: "test", role: staff.role, name: "Casey Placeholder" });
  const made = { teller: session(await createStaff(StaffRole.Teller)), admin: session(await createStaff(StaffRole.ComplianceAdmin)) };
  team = made;
  return made;
}

const answers = {
  posted: (data: unknown) => ({ status: 201, body: { data } }),
  pending: (data: unknown) => ({ status: 202, body: { data } }),
};

// The app's own way (D75): a teller requests; at $1,000.00 and above a
// compliance_admin approves. True when posted; false when refused because a
// debited account hasn't that much available.
export async function reverseAsStaff(journalId: string): Promise<boolean> {
  const { teller, admin } = await staffTeam();
  const reference = await referenceOf(journalId);
  try {
    const { answer } = await reversalService.request(teller, { reference, reason: "posted_in_error" as never }, randomUUID(), answers);
    const request = (answer.body as { data: { request: { id: string; status: ReversalStatus } } }).data.request;
    if (request.status === ReversalStatus.Pending) {
      try {
        await reversalService.approve(admin, request.id, {}, randomUUID(), answers.posted);
      } catch (error) {
        // Nothing moved: the request stays pending; cancel it so the journal
        // can be tried again.
        await reversalService.cancel(teller, request.id, randomUUID(), answers.posted);
        throw error;
      }
    }
    return true;
  } catch (error) {
    if (error instanceof ReversalRefused && error.reason === ReversalRefusal.InsufficientFunds) return false;
    throw error;
  }
}
