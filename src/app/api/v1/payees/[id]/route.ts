import { NextRequest } from "next/server";
import { payeeController } from "@/lib/server/payee/controller";
import { payeeValidator } from "@/lib/server/payee/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

type Context = RouteContext<"/api/v1/payees/[id]">;

// The nickname only.
async function rename(req: NextRequest, { params }: Context) {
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

  const validation = payeeValidator.validateNickname(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return payeeController.rename(memberId, sessionId, (await params).id, validation.value.nickname);
}

async function remove(req: NextRequest, { params }: Context) {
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

  const validation = payeeValidator.validateEmpty(await utils.parseOptionalJsonBody(req));
  if (!validation.valid) return validation.response;

  return payeeController.remove(memberId, sessionId, (await params).id);
}

export const PUT = utils.withErrorHandling(rename);
export const DELETE = utils.withErrorHandling(remove);
