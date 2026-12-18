import { randomUUID } from "node:crypto";
import { POST as cancelRoute } from "@/app/api/v1/schedules/[id]/cancel/route";
import { POST as changeRoute } from "@/app/api/v1/schedules/[id]/change/route";
import { GET as detailRoute } from "@/app/api/v1/schedules/[id]/route";
import { POST as skipRoute } from "@/app/api/v1/schedules/[id]/skip/route";
import { GET as listRoute, POST as createRoute } from "@/app/api/v1/schedules/route";
import type { IScheduleDetailsDto, IScheduleDto } from "@/lib/server/schedule/interface";
import { call, type CallOptions } from "./http";
import type { Payer, Refused } from "./transfers";

type Extra = Partial<CallOptions> & { key?: string | null };
const as = (who: Payer) => ({ jar: who.jar, ip: who.ip });
const headersOf = (key: string | null, headers?: Record<string, string>) => ({ ...(key !== null && { "idempotency-key": key }), ...headers });

async function answerOf(pending: ReturnType<typeof call>) {
  const answer = await pending;
  const data = answer.body.data as ({ schedule?: IScheduleDto } & Refused) | null;
  return { ...answer, schedule: data?.schedule as IScheduleDto, refused: data as Refused };
}

// Monthly from checking to savings unless the body says otherwise.
export const createSchedule = (who: Payer, body: Record<string, unknown>, { key = randomUUID(), headers, ...extra }: Extra = {}) =>
  answerOf(call(createRoute, "/api/v1/schedules", { method: "POST", body, headers: headersOf(key, headers), ...as(who), ...extra }));

export const ownMonthly = (who: Payer, startDate: string, amountCents = 250_00, more: Record<string, unknown> = {}) => ({
  kind: "internal",
  fromAccountId: who.checking.publicId,
  toAccountId: who.savings.publicId,
  amountCents,
  frequency: "monthly",
  monthDay: Number(startDate.slice(8)) <= 28 ? Number(startDate.slice(8)) : "last",
  startDate,
  end: { type: "never" },
  ...more,
});

export const schedulesOf = async (who: Payer) => ((await call(listRoute, "/api/v1/schedules", as(who))).body.data as { schedules: IScheduleDto[] }).schedules;
export const scheduleDetails = async (who: Payer, id: string) => {
  const answer = await call(detailRoute, `/api/v1/schedules/${id}`, { params: { id }, ...as(who) });
  return { status: answer.status, schedule: (answer.body.data as { schedule?: IScheduleDetailsDto } | null)?.schedule as IScheduleDetailsDto };
};

const act = (route: Parameters<typeof call>[0], action: string) => (who: Payer, id: string, body: unknown = {}, { key = randomUUID(), headers, ...extra }: Extra = {}) =>
  answerOf(call(route, `/api/v1/schedules/${id}/${action}`, { method: "POST", body, params: { id }, headers: headersOf(key, headers), ...as(who), ...extra }));

export const changeSchedule = act(changeRoute, "change");
export const skipSchedule = (who: Payer, id: string, extra: Extra = {}) => act(skipRoute, "skip")(who, id, {}, extra);
export const cancelSchedule = (who: Payer, id: string, extra: Extra = {}) => act(cancelRoute, "cancel")(who, id, {}, extra);
