import { NextRequest } from "next/server";
import { PendingSignInKind } from "@/lib/server/pending-sign-in/enum";
import { authController } from "@/lib/server/auth/controller";
import { authValidator } from "@/lib/server/auth/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Opens only with the cookie a right password leaves behind (D28).
async function handler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.Mfa);
  if (!limit.valid) return limit.response;

  await connectDB();

  const pending = await auth.requirePendingSignIn(req, PendingSignInKind.MemberMfa);
  if (!pending.valid) return pending.response;

  const validation = authValidator.validateMfa(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  const accountLimit = await rateLimiter.byAccount(RateLimitBucket.MfaAccount, pending.value.subjectId);
  if (!accountLimit.valid) return accountLimit.response;

  return authController.verifyMfa(validation.value, pending.value, req);
}

export const POST = utils.withErrorHandling(handler);
