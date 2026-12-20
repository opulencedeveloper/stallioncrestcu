import { NextRequest } from "next/server";
import { disputeController } from "@/lib/server/dispute/controller";
import { DisputeRefusal } from "@/lib/server/dispute/enum";
import { disputeValidator } from "@/lib/server/dispute/validator";
import { idempotencyService } from "@/lib/server/idempotency/service";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Resolve for the member or for the credit union (D77, E9, E19). Moves money.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/disputes/[id]/resolve">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffDisputes);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.DisputesResolve);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffDisputesAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { id } = await params;
  if (!disputeValidator.isDisputeId(id)) return disputeController.notFound({ staff: session.value }, { at: "resolve", dispute: id.slice(0, 64) });

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return disputeController.refuse({ staff: session.value }, DisputeRefusal.InvalidKey, key.response, { at: "resolve", dispute: id });

  const validation = disputeValidator.validateResolve(await utils.parseJsonBody(req));
  if (!validation.valid) return disputeController.refuse({ staff: session.value }, DisputeRefusal.InvalidRequest, validation.response, { at: "resolve", dispute: id });

  return disputeController.resolve(session.value, id, validation.value, key.value);
}

export const POST = utils.withErrorHandling(handler);
