import { NextRequest } from "next/server";
import { cardController } from "@/lib/server/card/controller";
import { cardValidator } from "@/lib/server/card/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Report the card lost: for good, with a replacement at once (D56).
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/cards/[id]/report-lost">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.CardChanges);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.CardChangesAccount, session.value.memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const validation = cardValidator.validateEmpty(await utils.parseOptionalJsonBody(req));
  if (!validation.valid) return validation.response;

  return cardController.reportLost(session.value, (await params).id);
}

export const POST = utils.withErrorHandling(handler);
