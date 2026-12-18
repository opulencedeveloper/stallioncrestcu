import { NextRequest } from "next/server";
import { payeeController } from "@/lib/server/payee/controller";
import { payeeValidator } from "@/lib/server/payee/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The member's payees, at invented billers (D52).
async function list(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Payees);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = payeeValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return payeeController.list(session.value.memberId);
}

// One of the invented billers' accounts, by its id. There is no way to send a name or a number.
async function link(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.PayeeChanges);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;
  const { memberId, sessionId } = session.value;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.PayeeChangesAccount, memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const validation = payeeValidator.validateAdd(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return payeeController.add(memberId, sessionId, validation.value);
}

export const GET = utils.withErrorHandling(list);
export const POST = utils.withErrorHandling(link);
