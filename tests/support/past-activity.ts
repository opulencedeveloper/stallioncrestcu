import { randomUUID } from "node:crypto";
import { POST as finishRoute } from "@/app/api/v1/staff/members/[publicId]/past-activity/finish/route";
import { GET as formRoute, POST as postRoute } from "@/app/api/v1/staff/members/[publicId]/past-activity/route";
import type { IPastActivityAccountDto, IPastActivityEntryDto, IPastActivityFormDto } from "@/lib/server/past-activity/interface";
import { call, type CallOptions } from "./http";
import type { Extra, Who } from "./staff-members";

// Past activity a Manager adds (owner, 2026-12-25), for tests only.
type Answer = Awaited<ReturnType<typeof call>>;
const read = <T>(answer: Answer) => ({ ...answer, data: (answer.body?.data ?? null) as T | null, reason: (answer.body?.data as { reason?: string } | null)?.reason });
const as = (who: Who, extra: Partial<CallOptions> = {}): CallOptions => ({ jar: who.jar, ip: who.ip, ...extra });
const path = (publicId: string) => `/api/v1/staff/members/${publicId}/past-activity`;

export const pastActivityForm = async (staff: Who, publicId: string, extra: Partial<CallOptions> = {}) =>
  read<IPastActivityFormDto>(await call(formRoute, path(publicId), { params: { publicId }, ...as(staff, extra) }));

export const addPastActivity = async (staff: Who, publicId: string, body: unknown, { key, headers = {}, ...extra }: Extra = {}) =>
  read<{ entry: IPastActivityEntryDto; account: IPastActivityAccountDto; field?: string; earliestDate?: string | null }>(
    await call(postRoute, path(publicId), { method: "POST", body, params: { publicId }, headers: { ...(key !== null && { "idempotency-key": key ?? randomUUID() }), ...headers }, ...as(staff, extra) }),
  );

export const finishPastActivity = async (staff: Who, publicId: string, body: unknown, extra: Partial<CallOptions> = {}) =>
  read<{ changed: boolean; account: IPastActivityAccountDto }>(await call(finishRoute, `${path(publicId)}/finish`, { method: "POST", body, params: { publicId }, ...as(staff, extra) }));
