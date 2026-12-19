import { NextRequest } from "next/server";
import { checkDepositController } from "@/lib/server/check-deposit/controller";
import { checkDepositValidator } from "@/lib/server/check-deposit/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";
import { idempotencyService } from "@/lib/server/idempotency/service";

// Approve: the amount read must equal the member's (D66, E5). Moves
// money: an Idempotency-Key, scoped to this staff member.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/check-deposits/[id]/approve">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffCheckReview);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.CheckDepositsReview);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffCheckReviewAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return key.response;

  const validation = checkDepositValidator.validateApprove(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return checkDepositController.approve(session.value, (await params).id, validation.value, key.value);
}

export const POST = utils.withErrorHandling(handler);
