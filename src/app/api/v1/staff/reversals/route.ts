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

// Request a reversal of a whole posted journal (D75). Under $1,000.00 it
// posts at once; at or above, it waits for a second approver. Money moves:
// an Idempotency-Key scoped to this staff member.
async function postHandler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffReversals);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.ReversalsRequest);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffReversalsAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return reversalController.refuse(session.value, ReversalRefusal.InvalidKey, key.response, { at: "request" });

  const validation = reversalValidator.validateRequest(await utils.parseJsonBody(req));
  if (!validation.valid) return reversalController.refuse(session.value, ReversalRefusal.InvalidRequest, validation.response, { at: "request" });

  return reversalController.request(session.value, validation.value, key.value);
}

// The requests: a teller's own; for approvers the queue and all (D75).
async function getHandler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMemberRead);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.ReversalsRequest);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMemberReadAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const validation = reversalValidator.validateList(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return reversalController.refuse(session.value, ReversalRefusal.InvalidRequest, validation.response, { at: "list" });

  return reversalController.list(session.value, validation.value);
}

export const POST = utils.withErrorHandling(postHandler);
export const GET = utils.withErrorHandling(getHandler);
