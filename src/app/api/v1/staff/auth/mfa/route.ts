import { NextRequest } from "next/server";
import { PendingSignInKind } from "@/lib/server/pending-sign-in/enum";
import { staffController } from "@/lib/server/staff/controller";
import { staffValidator } from "@/lib/server/staff/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMfa);
  if (!limit.valid) return limit.response;

  await connectDB();

  const pending = await auth.requirePendingSignIn(req, PendingSignInKind.StaffMfa);
  if (!pending.valid) return pending.response;

  const validation = staffValidator.validateCode(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  const accountLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMfaAccount, pending.value.subjectId);
  if (!accountLimit.valid) return accountLimit.response;

  return staffController.verifyMfa(validation.value, pending.value, req);
}

export const POST = utils.withErrorHandling(handler);
