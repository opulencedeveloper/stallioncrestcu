import { NextRequest } from "next/server";
import { idempotencyService } from "@/lib/server/idempotency/service";
import { reversalController } from "@/lib/server/reversal/controller";
import { ReversalRefusal } from "@/lib/server/reversal/enum";
import { reversalValidator } from "@/lib/server/reversal/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Reject a pending reversal with a reason (D75). Nothing moves.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/reversals/[id]/reject">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffReversals);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.ReversalsApprove);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffReversalsAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { id } = await params;
  if (!reversalValidator.isRequestId(id)) return reversalController.notFound(session.value, { at: "reject", request: id.slice(0, 64) });

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return reversalController.refuse(session.value, ReversalRefusal.InvalidKey, key.response, { at: "reject", request: id });

  const validation = reversalValidator.validateReject(await utils.parseJsonBody(req));
  if (!validation.valid) return reversalController.refuse(session.value, ReversalRefusal.InvalidRequest, validation.response, { at: "reject", request: id });

  return reversalController.reject(session.value, id, validation.value, key.value);
}

export const POST = utils.withErrorHandling(handler);
