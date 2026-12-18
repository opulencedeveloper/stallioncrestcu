import { NextRequest } from "next/server";
import { idempotencyService } from "@/lib/server/idempotency/service";
import { scheduleController } from "@/lib/server/schedule/controller";
import { scheduleValidator } from "@/lib/server/schedule/validator";
import { TransferRefusal } from "@/lib/server/transfer/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The member's scheduled and recurring transfers (MOV-011, MOV-012, D54).
async function list(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Schedules);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = scheduleValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return scheduleController.list(session.value.memberId);
}

// Sets one up. Moves no money itself, but has every check of a money route
// (D54): the job makes its transfers through the same services.
async function create(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.ScheduleChanges);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.ScheduleChangesAccount, session.value.memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return scheduleController.refuse(TransferRefusal.InvalidKey, session.value, key.response);

  const validation = scheduleValidator.validateCreate(await utils.parseJsonBody(req));
  if (!validation.valid) return scheduleController.refuse(TransferRefusal.InvalidRequest, session.value, validation.response);

  return scheduleController.create(validation.value, { ...session.value, key: key.value });
}

export const GET = utils.withErrorHandling(list);
export const POST = utils.withErrorHandling(create);
