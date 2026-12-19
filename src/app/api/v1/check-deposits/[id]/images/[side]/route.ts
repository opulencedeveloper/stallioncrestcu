import { NextRequest } from "next/server";
import { checkDepositController } from "@/lib/server/check-deposit/controller";
import { checkDepositValidator } from "@/lib/server/check-deposit/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// A photo of the member's own deposit: no-store, nosniff, inline (§9).
// Another member's, or one already deleted, answers 404.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/check-deposits/[id]/images/[side]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.CheckDeposits);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const { id, side } = await params;
  const validation = checkDepositValidator.validateSide({ ...Object.fromEntries(req.nextUrl.searchParams), side });
  if (!validation.valid) return utils.notFound();

  return checkDepositController.memberImage(session.value.memberId, id, validation.value.side);
}

export const GET = utils.withErrorHandling(handler);
