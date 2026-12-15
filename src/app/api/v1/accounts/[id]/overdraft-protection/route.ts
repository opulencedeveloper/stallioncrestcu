import { NextRequest } from "next/server";
import { accountController } from "@/lib/server/account/controller";
import { accountValidator } from "@/lib/server/account/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The member's own setting. Moves no money.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/accounts/[id]/overdraft-protection">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.AccountSettings);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;
  const { memberId, sessionId } = session.value;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.AccountSettingsAccount, memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const validation = accountValidator.validateOverdraftProtection(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  const { id } = await params;
  return accountController.setOverdraftProtection(memberId, sessionId, id, validation.value.enabled);
}

export const PUT = utils.withErrorHandling(handler);
