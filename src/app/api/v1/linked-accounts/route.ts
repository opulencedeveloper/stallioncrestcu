import { NextRequest } from "next/server";
import { linkedAccountController } from "@/lib/server/linked-account/controller";
import { linkedAccountValidator } from "@/lib/server/linked-account/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The member's accounts at other banks (D51).
async function list(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.LinkedAccounts);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = linkedAccountValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return linkedAccountController.list(session.value.memberId);
}

// One of the invented accounts, by its id. There is no way to send a number.
async function link(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.LinkedAccountChanges);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;
  const { memberId, sessionId } = session.value;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.LinkedAccountChangesAccount, memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const validation = linkedAccountValidator.validateLink(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return linkedAccountController.link(memberId, sessionId, validation.value);
}

export const GET = utils.withErrorHandling(list);
export const POST = utils.withErrorHandling(link);
