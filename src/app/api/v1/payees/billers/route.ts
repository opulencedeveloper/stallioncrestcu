import { NextRequest } from "next/server";
import { payeeController } from "@/lib/server/payee/controller";
import { payeeValidator } from "@/lib/server/payee/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The billers and their accounts that can be added as payees (D52).
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Payees);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = payeeValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return payeeController.billers(session.value.memberId);
}

export const GET = utils.withErrorHandling(handler);
