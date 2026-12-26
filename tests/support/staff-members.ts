import { randomUUID } from "node:crypto";
import { GET as accountRoute } from "@/app/api/v1/staff/members/[publicId]/accounts/[accountId]/route";
import { GET as statementRoute } from "@/app/api/v1/staff/members/[publicId]/accounts/[accountId]/statements/[period]/route";
import { GET as historyRoute } from "@/app/api/v1/staff/members/[publicId]/accounts/[accountId]/transactions/route";
import { POST as deleteRoute } from "@/app/api/v1/staff/members/[publicId]/delete/route";
import { POST as releaseRoute } from "@/app/api/v1/staff/members/[publicId]/holds/[holdId]/release/route";
import { POST as placeRoute } from "@/app/api/v1/staff/members/[publicId]/holds/route";
import { POST as lockRoute } from "@/app/api/v1/staff/members/[publicId]/lock/route";
import { GET as overviewRoute } from "@/app/api/v1/staff/members/[publicId]/route";
import { POST as revokeRoute } from "@/app/api/v1/staff/members/[publicId]/sessions/revoke/route";
import { POST as unlockRoute } from "@/app/api/v1/staff/members/[publicId]/unlock/route";
import { GET as searchRoute } from "@/app/api/v1/staff/members/route";
import type { IStaffHoldDto } from "@/lib/server/hold/interface";
import Member from "@/lib/server/member/entity";
import type { IMemberSearchPageDto, IStaffAccountDetailsDto, IStaffMemberDto } from "@/lib/server/staff-member/interface";
import { call, type CallOptions, type CookieJar } from "./http";

export type Who = { jar: CookieJar; ip?: string };
export type Extra = Partial<CallOptions> & { key?: string | null };

const as = (who: Who, extra: Partial<CallOptions> = {}): CallOptions => ({ jar: who.jar, ip: who.ip, ...extra });
const withKey = (key: string | null | undefined, headers: Record<string, string> = {}) => ({ ...(key !== null && { "idempotency-key": key ?? randomUUID() }), ...headers });

type Answer = Awaited<ReturnType<typeof call>>;
const read = <T>(answer: Answer) => ({ ...answer, data: (answer.body?.data ?? null) as T | null, reason: (answer.body?.data as { reason?: string } | null)?.reason });

// The public id staff pages use for a member.
export const publicIdOf = async (memberId: string) => (await Member.findById(memberId, { publicId: 1 }).lean())!.publicId!;

export const search = async (staff: Who, query: Record<string, string>, extra: Partial<CallOptions> = {}) =>
  read<IMemberSearchPageDto>(await call(searchRoute, `/api/v1/staff/members?${new URLSearchParams(query)}`, as(staff, extra)));

export const overview = async (staff: Who, publicId: string, extra: Partial<CallOptions> = {}) =>
  read<IStaffMemberDto>(await call(overviewRoute, `/api/v1/staff/members/${publicId}`, { params: { publicId }, ...as(staff, extra) }));

export const accountView = async (staff: Who, publicId: string, accountId: string, extra: Partial<CallOptions> = {}) =>
  read<IStaffAccountDetailsDto>(await call(accountRoute, `/api/v1/staff/members/${publicId}/accounts/${accountId}`, { params: { publicId, accountId }, ...as(staff, extra) }));

export const historyView = async (staff: Who, publicId: string, accountId: string, query = "", extra: Partial<CallOptions> = {}) =>
  read<{ transactions: { amountCents: number; balanceAfterCents: number; memo: string }[]; nextCursor: number | null; matchCount: number }>(
    await call(historyRoute, `/api/v1/staff/members/${publicId}/accounts/${accountId}/transactions${query}`, { params: { publicId, accountId }, ...as(staff, extra) }),
  );

export const statementView = async (staff: Who, publicId: string, accountId: string, period: string, extra: Partial<CallOptions> = {}) =>
  read<{ period: string; closingBalanceCents: number }>(
    await call(statementRoute, `/api/v1/staff/members/${publicId}/accounts/${accountId}/statements/${period}`, { params: { publicId, accountId, period }, ...as(staff, extra) }),
  );

export const placeHold = async (staff: Who, publicId: string, body: unknown, { key, headers, ...extra }: Extra = {}) =>
  read<{ hold: IStaffHoldDto; availableCents: number; availableAtPlacingCents?: number; field?: string }>(
    await call(placeRoute, `/api/v1/staff/members/${publicId}/holds`, { method: "POST", body, params: { publicId }, headers: withKey(key, headers), ...as(staff, extra) }),
  );

export const releaseHold = async (staff: Who, publicId: string, holdId: string, body: unknown = { reason: "resolved" }, { key, headers, ...extra }: Extra = {}) =>
  read<{ hold: IStaffHoldDto; availableCents: number }>(
    await call(releaseRoute, `/api/v1/staff/members/${publicId}/holds/${holdId}/release`, { method: "POST", body, params: { publicId, holdId }, headers: withKey(key, headers), ...as(staff, extra) }),
  );

type ChangeRoute = Parameters<typeof call>[0];
const change = (route: ChangeRoute, path: string) => async (staff: Who, publicId: string, body: unknown, { key, headers, ...extra }: Extra = {}) =>
  read<{ status?: string; changed?: boolean; sessionsEnded?: number }>(
    await call(route, `/api/v1/staff/members/${publicId}/${path}`, { method: "POST", body, params: { publicId }, headers: withKey(key, headers), ...as(staff, extra) }),
  );

export const lockMember = change(lockRoute as ChangeRoute, "lock");
export const deleteMember = change(deleteRoute as ChangeRoute, "delete");
export const unlockMember = change(unlockRoute as ChangeRoute, "unlock");
export const revokeSessions = change(revokeRoute as ChangeRoute, "sessions/revoke");
