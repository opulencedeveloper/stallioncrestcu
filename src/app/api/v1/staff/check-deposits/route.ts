import { NextRequest } from "next/server";
import { checkDepositController } from "@/lib/server/check-deposit/controller";
import { checkDepositValidator } from "@/lib/server/check-deposit/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The queue of deposits waiting for a reviewer, oldest first (D66).
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffCheckDeposits);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.CheckDepositsReview);
  if (!session.valid) return session.response;

  const validation = checkDepositValidator.validatePage(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return checkDepositController.queue(session.value, validation.value.page ?? 1);
}

export const GET = utils.withErrorHandling(handler);
