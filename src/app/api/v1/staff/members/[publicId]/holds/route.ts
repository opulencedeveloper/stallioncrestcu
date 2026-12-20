import { NextRequest } from "next/server";
import { holdController } from "@/lib/server/hold/controller";
import { StaffHoldRefusal } from "@/lib/server/hold/enum";
import { holdValidator } from "@/lib/server/hold/validator";
import { idempotencyService } from "@/lib/server/idempotency/service";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Place a staff hold on a member's open checking or savings (D69).
// Changes the available balance: an Idempotency-Key scoped to this staff
// member.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/members/[publicId]/holds">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffHolds);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.HoldsManage);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffHoldsAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { publicId } = await params;
  const key = idempotencyService.requireKey(req);
  if (!key.valid) return holdController.refuse(session.value, publicId, StaffHoldRefusal.InvalidKey, key.response);

  const validation = holdValidator.validatePlace(await utils.parseJsonBody(req));
  if (!validation.valid) return holdController.refuse(session.value, publicId, StaffHoldRefusal.InvalidRequest, validation.response);

  return holdController.place(session.value, publicId, validation.value, key.value);
}

export const POST = utils.withErrorHandling(handler);
