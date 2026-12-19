import { NextRequest } from "next/server";
import { certificateController } from "@/lib/server/certificate/controller";
import { certificateValidator } from "@/lib/server/certificate/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The terms a certificate opened today would have, and the penalty in
// dollars for an amount, for the review (D60). Reads only.
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Certificates);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = certificateValidator.validateQuote(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return certificateController.quote(session.value.memberId, validation.value.amountCents ?? null);
}

export const GET = utils.withErrorHandling(handler);
