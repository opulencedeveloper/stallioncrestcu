import { NextRequest } from "next/server";
import { checkDepositController } from "@/lib/server/check-deposit/controller";
import { checkDepositValidator } from "@/lib/server/check-deposit/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The sample check, front or back, as a PNG drawn for the signed-in member
// (D63). Never a real check, and never a file anyone else can fetch.
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.CheckSample);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = checkDepositValidator.validateSample(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return checkDepositController.sample(session.value.memberId, validation.value.side, validation.value.amountCents);
}

export const GET = utils.withErrorHandling(handler);
