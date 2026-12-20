import { NextRequest } from "next/server";
import { disputeController } from "@/lib/server/dispute/controller";
import { DisputeRefusal } from "@/lib/server/dispute/enum";
import { disputeValidator } from "@/lib/server/dispute/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Can this debit of the member's own account be disputed, and why not.
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Disputes);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = disputeValidator.validateQuote(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return disputeController.refuse({ member: session.value }, DisputeRefusal.InvalidRequest, validation.response, { at: "quote" });

  return disputeController.quote(session.value, validation.value);
}

export const GET = utils.withErrorHandling(handler);
