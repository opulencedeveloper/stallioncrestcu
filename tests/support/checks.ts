import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { POST as approveRoute } from "@/app/api/v1/staff/check-deposits/[id]/approve/route";
import { POST as claimRoute } from "@/app/api/v1/staff/check-deposits/[id]/claim/route";
import { GET as staffImageRoute } from "@/app/api/v1/staff/check-deposits/[id]/images/[side]/route";
import { POST as rejectRoute } from "@/app/api/v1/staff/check-deposits/[id]/reject/route";
import { GET as staffDetailRoute } from "@/app/api/v1/staff/check-deposits/[id]/route";
import { GET as queueRoute } from "@/app/api/v1/staff/check-deposits/route";
import { GET as waitingRoute } from "@/app/api/v1/staff/check-deposits/waiting/route";
import { GET as memberImageRoute } from "@/app/api/v1/check-deposits/[id]/images/[side]/route";
import { GET as detailRoute } from "@/app/api/v1/check-deposits/[id]/route";
import { POST as uploadRoute } from "@/app/api/v1/check-deposits/images/route";
import { GET as listRoute, POST as submitRoute } from "@/app/api/v1/check-deposits/route";
import { GET as sampleRoute } from "@/app/api/v1/check-deposits/sample/route";
import type { ICheckDepositDto, ICheckDepositPageDto, ICheckImageDto, IStaffCheckDetailsDto, IStaffCheckQueueDto } from "@/lib/server/check-deposit/interface";
import { JobLock } from "@/lib/server/job/entity";
import { JobName } from "@/lib/server/job/enum";
import { call, makeRequest, type CallOptions, type CookieJar } from "./http";
import { runJobs } from "./external";
import type { Payer } from "./transfers";

type Extra = Partial<CallOptions> & { key?: string | null };
type Who = { jar: CookieJar; ip?: string };
const as = (who: Who, extra: Partial<CallOptions> = {}): CallOptions => ({ jar: who.jar, ip: who.ip, ...extra });
const data = <T>(answer: { body: { data: unknown } | null }) => (answer.body?.data ?? null) as T | null;

// ----- Pictures to upload, made here -----

export const png = (width = 1200, height = 540, colour = "#e8efe9") => sharp({ create: { width, height, channels: 3, background: colour } }).png().toBuffer();
export const jpeg = (width = 1200, height = 540, colour = "#e8efe9") => sharp({ create: { width, height, channels: 3, background: colour } }).jpeg().toBuffer();
// Each call a different picture, so no two deposits share a file by chance.
let shade = 0;
export const photo = () => {
  shade += 1;
  const hex = (shade % 4096).toString(16).padStart(3, "0");
  return jpeg(1200, 540, `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`);
};

// ----- Member -----

export async function upload(who: Who, side: unknown, bytes: Uint8Array | Buffer, extra: Partial<CallOptions> = {}) {
  const answer = await call(uploadRoute, `/api/v1/check-deposits/images?side=${String(side)}`, { method: "POST", binaryBody: new Uint8Array(bytes), ...as(who, extra) });
  return { ...answer, image: data<{ image: ICheckImageDto }>(answer)?.image ?? null, reason: data<{ reason?: string }>(answer)?.reason };
}

export async function submitDeposit(who: Payer, amountCents: unknown, { key = randomUUID(), headers, account = who.checking.publicId, front, back, body = {}, ...extra }: Extra & { account?: unknown; front?: unknown; back?: unknown; body?: object } = {}) {
  const frontImageId = front === undefined ? (await upload(who, "front", await photo())).image!.id : front;
  const backImageId = back === undefined ? (await upload(who, "back", await photo())).image!.id : back;
  const answer = await call(submitRoute, "/api/v1/check-deposits", {
    method: "POST",
    body: { accountId: account, amountCents, frontImageId, backImageId, ...body },
    headers: { ...(key !== null && { "idempotency-key": key }), ...headers },
    ...as(who),
    ...extra,
  });
  const found = data<{ deposit?: ICheckDepositDto; reason?: string; field?: string; leftTodayCents?: number }>(answer);
  return { ...answer, deposit: found?.deposit ?? null, reason: found?.reason, field: found?.field, key, frontImageId, backImageId };
}

export const depositsOf = async (who: Who) => data<ICheckDepositPageDto>(await call(listRoute, "/api/v1/check-deposits", as(who)))!;
export async function depositOf(who: Who, id: string) {
  const answer = await call(detailRoute, `/api/v1/check-deposits/${id}`, { ...as(who), params: { id } });
  return { ...answer, deposit: data<{ deposit: ICheckDepositDto }>(answer)?.deposit ?? null };
}

// Images and the sample come back as bytes, with their headers.
async function bytesOf(handler: (req: never, context: never) => Promise<Response>, path: string, options: CallOptions) {
  const context = options.params && { params: Promise.resolve(options.params) };
  const res = await handler(makeRequest(path, options) as never, context as never);
  return { res, status: res.status, bytes: Buffer.from(await res.arrayBuffer()) };
}
export const sample = (who: Who, query: string) => bytesOf(sampleRoute, `/api/v1/check-deposits/sample${query}`, as(who));
export const memberImage = (who: Who, id: string, side: string) => bytesOf(memberImageRoute, `/api/v1/check-deposits/${id}/images/${side}`, { ...as(who), params: { id, side } });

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
export const staffImage = (staff: Who, id: string, side: string) => bytesOf(staffImageRoute, `/api/v1/staff/check-deposits/${id}/images/${side}`, { ...as(staff), params: { id, side } });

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

export const CHECK_JOBS = [JobName.CheckCollection, JobName.HoldRelease, JobName.CheckImages];
export const runCheckJobs = async (jobs = CHECK_JOBS) => {
  await JobLock.deleteMany({});
  return runJobs(jobs);
};
