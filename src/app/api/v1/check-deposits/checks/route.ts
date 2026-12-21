import { NextRequest } from "next/server";
import { checkDepositController } from "@/lib/server/check-deposit/controller";
import { checkDepositValidator } from "@/lib/server/check-deposit/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The member's own checks that can still be deposited (D101).
async function getHandler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.CheckDeposits);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = checkDepositValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return checkDepositController.checks(session.value.memberId);
}

// A check to deposit, made for the signed-in member (D101): values the page
// draws, never a file. At most 20 an hour per member. Moves no money.
async function postHandler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.CheckCreate);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.CheckCreateAccount, session.value.memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const validation = checkDepositValidator.validateMake(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return checkDepositController.makeCheck(session.value.memberId, session.value.sessionId, validation.value.amountCents);
}

export const GET = utils.withErrorHandling(getHandler);
export const POST = utils.withErrorHandling(postHandler);
