import { NextRequest } from "next/server";
import { checkDepositController } from "@/lib/server/check-deposit/controller";
import { checkDepositValidator } from "@/lib/server/check-deposit/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// A photo of a deposit for its reviewer: no-store, nosniff, inline (§9).
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/check-deposits/[id]/images/[side]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffCheckDeposits);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.CheckDepositsReview);
  if (!session.valid) return session.response;

  const { id, side } = await params;
  const validation = checkDepositValidator.validateSide({ ...Object.fromEntries(req.nextUrl.searchParams), side });
  if (!validation.valid) return utils.notFound();

  return checkDepositController.staffImage(session.value, id, validation.value.side);
}

export const GET = utils.withErrorHandling(handler);
