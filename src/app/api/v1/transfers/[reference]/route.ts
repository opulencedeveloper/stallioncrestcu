import { NextRequest } from "next/server";
import { transferController } from "@/lib/server/transfer/controller";
import { transferValidator } from "@/lib/server/transfer/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// One of the member's transfers with its steps.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/transfers/[reference]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.TransferHistory);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = transferValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return transferController.get(session.value.memberId, (await params).reference);
}

export const GET = utils.withErrorHandling(handler);
