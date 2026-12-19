import { NextRequest } from "next/server";
import { cardController } from "@/lib/server/card/controller";
import { cardValidator } from "@/lib/server/card/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// One card. Another member's answers like one that doesn't exist.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/cards/[id]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Cards);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = cardValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return cardController.get(session.value.memberId, (await params).id);
}

export const GET = utils.withErrorHandling(handler);
