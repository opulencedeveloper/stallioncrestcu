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

// Cash handed over or paid out at the counter (D104-D108). Under the
// threshold it posts at once; at or over it, it waits for a Manager who
// isn't the requester. Money moves: an Idempotency-Key scoped to this staff
// member.
async function postHandler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffCash);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.CashPost);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffCashAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return cashController.refuse(session.value, CashRefusal.InvalidKey, key.response, { at: "post" });

  const validation = cashValidator.validatePost(await utils.parseJsonBody(req));
  if (!validation.valid) return cashController.refuse(session.value, CashRefusal.InvalidRequest, validation.response, { at: "post" });

  return cashController.post(session.value, validation.value, key.value);
}

// The requests with today's totals: a teller's own; for Managers the
// waiting ones and all (D110).
async function getHandler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMemberRead);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.CashPost);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMemberReadAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const validation = cashValidator.validateList(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return cashController.refuse(session.value, CashRefusal.InvalidRequest, validation.response, { at: "list" });

  return cashController.list(session.value, validation.value);
}

export const POST = utils.withErrorHandling(postHandler);
export const GET = utils.withErrorHandling(getHandler);
