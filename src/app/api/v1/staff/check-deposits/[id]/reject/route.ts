import { NextRequest } from "next/server";
import { checkDepositController } from "@/lib/server/check-deposit/controller";
import { checkDepositValidator } from "@/lib/server/check-deposit/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Reject with a reason from the list and a note for staff only (D66).
// Moves no money.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/check-deposits/[id]/reject">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffCheckReview);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.CheckDepositsReview);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffCheckReviewAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const validation = checkDepositValidator.validateReject(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return checkDepositController.reject(session.value, (await params).id, validation.value);
}

export const POST = utils.withErrorHandling(handler);
