import { NextRequest } from "next/server";
import { mfaController } from "@/lib/server/mfa/controller";
import { mfaValidator } from "@/lib/server/mfa/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.MfaSettings);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = mfaValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return mfaController.status(session.value);
}

export const GET = utils.withErrorHandling(handler);
