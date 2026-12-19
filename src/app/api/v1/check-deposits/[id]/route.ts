import { NextRequest } from "next/server";
import { checkDepositController } from "@/lib/server/check-deposit/controller";
import { checkDepositValidator } from "@/lib/server/check-deposit/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// One of the member's own deposits, with its steps. Another member's
// answers 404.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/check-deposits/[id]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.CheckDeposits);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = checkDepositValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return checkDepositController.get(session.value.memberId, (await params).id);
}

export const GET = utils.withErrorHandling(handler);
