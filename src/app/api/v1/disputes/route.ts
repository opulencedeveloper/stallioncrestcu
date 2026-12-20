import { NextRequest } from "next/server";
import { disputeController } from "@/lib/server/dispute/controller";
import { DisputeRefusal } from "@/lib/server/dispute/enum";
import { disputeValidator } from "@/lib/server/dispute/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";
import { idempotencyService } from "@/lib/server/idempotency/service";

// A member disputes a debit on their own account (D76). No money moves on
// submit; the dispute, its audit record and notification are one
// transaction. Idempotency-Key scoped to the member.
async function postHandler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.DisputeChanges);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.DisputeChangesAccount, session.value.memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return disputeController.refuse({ member: session.value }, DisputeRefusal.InvalidKey, key.response, { at: "submit" });

  const validation = disputeValidator.validateSubmit(await utils.parseJsonBody(req));
  if (!validation.valid) return disputeController.refuse({ member: session.value }, DisputeRefusal.InvalidRequest, validation.response, { at: "submit" });

  return disputeController.submit(session.value, validation.value, key.value);
}

// The member's own disputes, newest first.
async function getHandler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Disputes);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  return disputeController.list(session.value);
}

export const POST = utils.withErrorHandling(postHandler);
export const GET = utils.withErrorHandling(getHandler);
