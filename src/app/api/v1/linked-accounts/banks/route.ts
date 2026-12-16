import { NextRequest } from "next/server";
import { linkedAccountController } from "@/lib/server/linked-account/controller";
import { linkedAccountValidator } from "@/lib/server/linked-account/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The banks and accounts that can be linked (D51).
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.LinkedAccounts);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = linkedAccountValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return linkedAccountController.banks(session.value.memberId);
}

export const GET = utils.withErrorHandling(handler);
