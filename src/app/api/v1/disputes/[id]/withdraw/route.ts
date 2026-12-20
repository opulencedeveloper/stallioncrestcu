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

// The member withdraws a dispute staff haven't acted on yet (D76).
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/disputes/[id]/withdraw">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.DisputeChanges);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.DisputeChangesAccount, session.value.memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const { id } = await params;
  if (!disputeValidator.isDisputeId(id)) return disputeController.notFound({ member: session.value }, { at: "withdraw", dispute: id.slice(0, 64) });

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return disputeController.refuse({ member: session.value }, DisputeRefusal.InvalidKey, key.response, { at: "withdraw", dispute: id });

  const validation = disputeValidator.validateEmpty(await utils.parseJsonBody(req));
  if (!validation.valid) return disputeController.refuse({ member: session.value }, DisputeRefusal.InvalidRequest, validation.response, { at: "withdraw", dispute: id });

  return disputeController.withdraw(session.value, id, key.value);
}

export const POST = utils.withErrorHandling(handler);
