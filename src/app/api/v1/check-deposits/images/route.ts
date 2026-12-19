import { NextRequest } from "next/server";
import { checkDepositController } from "@/lib/server/check-deposit/controller";
import { checkDepositValidator } from "@/lib/server/check-deposit/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// One photo of the check, front or back, as the raw body (D63, §9): JPEG
// or PNG by its bytes, at most 2 MB (refused before the rest is read), at
// most 20 an hour per member.
async function handler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.CheckUpload);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.CheckUploadAccount, session.value.memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const validation = checkDepositValidator.validateSide(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return checkDepositController.upload(req.body, req.headers.get("content-length"), session.value.memberId, session.value.sessionId, validation.value.side);
}

export const POST = utils.withErrorHandling(handler);
