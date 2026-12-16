import { NextRequest } from "next/server";
import { transferController } from "@/lib/server/transfer/controller";
import { transferValidator } from "@/lib/server/transfer/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Everything the member sent or brought, newest first.
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.TransferHistory);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = transferValidator.validateQuery(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return transferController.list(session.value.memberId, validation.value);
}

export const GET = utils.withErrorHandling(handler);
