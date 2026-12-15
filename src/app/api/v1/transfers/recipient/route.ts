import { NextRequest } from "next/server";
import { transferController } from "@/lib/server/transfer/controller";
import { transferValidator } from "@/lib/server/transfer/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Finds who to pay. A POST, so no email or Member number is ever in an
// address or a log. Few tries, so nobody can collect who is a member (D42).
async function handler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.RecipientLookup);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;
  const { memberId } = session.value;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.RecipientLookupAccount, memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const validation = transferValidator.validateRecipient(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return transferController.findRecipient(memberId, validation.value.recipient);
}

export const POST = utils.withErrorHandling(handler);
