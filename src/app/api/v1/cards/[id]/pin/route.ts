import { NextRequest } from "next/server";
import { cardController } from "@/lib/server/card/controller";
import { cardValidator } from "@/lib/server/card/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Set or change the PIN: the password again (and the code when two-step
// sign-in is on), then the new PIN twice. At most 5 tries an hour per
// member, every try counted (D56).
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/cards/[id]/pin">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.CardPin);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.CardPinAccount, session.value.memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const validation = cardValidator.validatePin(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return cardController.setPin(session.value, (await params).id, validation.value, req);
}

export const POST = utils.withErrorHandling(handler);
