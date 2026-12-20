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

// The second approver (D75): a compliance_admin who isn't the requester.
// Posts the reversal, everything checked again in the transaction.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/reversals/[id]/approve">) {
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
  if (!reversalValidator.isRequestId(id)) return reversalController.notFound(session.value, { at: "approve", request: id.slice(0, 64) });

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return reversalController.refuse(session.value, ReversalRefusal.InvalidKey, key.response, { at: "approve", request: id });

  const validation = reversalValidator.validateApprove(await utils.parseJsonBody(req));
  if (!validation.valid) return reversalController.refuse(session.value, ReversalRefusal.InvalidRequest, validation.response, { at: "approve", request: id });

  return reversalController.approve(session.value, id, validation.value, key.value);
}

export const POST = utils.withErrorHandling(handler);
