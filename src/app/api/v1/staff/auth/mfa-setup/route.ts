import { NextRequest } from "next/server";
import { PendingSignInKind } from "@/lib/server/pending-sign-in/enum";
import { staffController } from "@/lib/server/staff/controller";
import { staffValidator } from "@/lib/server/staff/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// First sign-in only: the setup cookie opens this and the confirm route.
async function handler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMfaSetup);
  if (!limit.valid) return limit.response;

  await connectDB();

  const pending = await auth.requirePendingSignIn(req, PendingSignInKind.StaffMfaSetup);
  if (!pending.valid) return pending.response;

  const validation = staffValidator.validateEmpty(await utils.parseOptionalJsonBody(req));
  if (!validation.valid) return validation.response;

  return staffController.startMfaSetup(pending.value);
}

export const POST = utils.withErrorHandling(handler);
