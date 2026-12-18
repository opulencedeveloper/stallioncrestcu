import { NextRequest } from "next/server";
import { externalTransferController } from "@/lib/server/external-transfer/controller";
import { transferValidator } from "@/lib/server/transfer/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The dates and the limits of a transfer with another bank sent now, or the
// dates of one a schedule makes on a later date (D54).
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.TransferHistory);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = transferValidator.validateDatesQuery(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return externalTransferController.schedule(session.value.memberId, validation.value.date);
}

export const GET = utils.withErrorHandling(handler);
