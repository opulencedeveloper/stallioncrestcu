import { NextRequest } from "next/server";
import { authController } from "@/lib/server/auth/controller";
import { authValidator } from "@/lib/server/auth/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.ResetPassword);
  if (!limit.valid) return limit.response;

  const validation = authValidator.validateResetPassword(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  const accountLimit = await rateLimiter.byAccount(RateLimitBucket.ResetPasswordAccount, validation.value.email);
  if (!accountLimit.valid) return accountLimit.response;

  await connectDB();

  return authController.resetPassword(validation.value, req);
}

export const POST = utils.withErrorHandling(handler);
