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

// The amount, the next date or the end. Every check of a money route (D54).
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/schedules/[id]/change">) {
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

  const validation = scheduleValidator.validateChange(await utils.parseJsonBody(req));
  if (!validation.valid) return scheduleController.refuse(TransferRefusal.InvalidRequest, session.value, validation.response);

  const { id } = await params;
  const context = { ...session.value, key: key.value };
  return scheduleController.change(id, validation.value, context);
}

export const POST = utils.withErrorHandling(handler);
