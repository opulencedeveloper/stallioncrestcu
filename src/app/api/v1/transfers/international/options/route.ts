import { NextRequest } from "next/server";
import { internationalTransferController } from "@/lib/server/international/controller";
import { internationalTransferValidator } from "@/lib/server/international/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Reads only, apart from the money route (owner, 2026-12-25): no money
// route answers GET.
// The countries, their currency and rate, and the limits, for the form.
async function options(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Transfers);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = internationalTransferValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return internationalTransferController.options(session.value.memberId);
}

export const GET = utils.withErrorHandling(options);
