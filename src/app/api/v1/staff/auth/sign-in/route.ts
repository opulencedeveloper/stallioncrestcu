import { NextRequest } from "next/server";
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

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffSignIn);
  if (!limit.valid) return limit.response;

  const validation = staffValidator.validateSignIn(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  const accountLimit = await rateLimiter.byAccount(RateLimitBucket.StaffSignInAccount, validation.value.email);
  if (!accountLimit.valid) return accountLimit.response;

  await connectDB();

  return staffController.signIn(validation.value, req);
}

export const POST = utils.withErrorHandling(handler);
