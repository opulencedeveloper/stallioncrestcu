import { NextRequest } from "next/server";
import { idempotencyService } from "@/lib/server/idempotency/service";
import { cashController } from "@/lib/server/cash/controller";
import { CashRefusal } from "@/lib/server/cash/enum";
import { cashValidator } from "@/lib/server/cash/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The second person (D107): a Manager who isn't the requester. Posts the
// cash, everything checked again in the transaction.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/cash/[id]/approve">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffCash);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.CashApprove);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffCashAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { id } = await params;
  if (!cashValidator.isRequestId(id)) return cashController.notFound(session.value, { at: "approve", request: id.slice(0, 64) });

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return cashController.refuse(session.value, CashRefusal.InvalidKey, key.response, { at: "approve", request: id });

  const validation = cashValidator.validateApprove(await utils.parseJsonBody(req));
  if (!validation.valid) return cashController.refuse(session.value, CashRefusal.InvalidRequest, validation.response, { at: "approve", request: id });

  return cashController.approve(session.value, id, validation.value, key.value);
}

export const POST = utils.withErrorHandling(handler);
