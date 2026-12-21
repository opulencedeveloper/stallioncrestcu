import { NextRequest } from "next/server";
import { cashController } from "@/lib/server/cash/controller";
import { CashRefusal } from "@/lib/server/cash/enum";
import { cashValidator } from "@/lib/server/cash/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// One cash request and what it does to the account (D110). Read only,
// audited.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/cash/[id]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMemberRead);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.CashPost);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMemberReadAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { id } = await params;
  if (!cashValidator.isRequestId(id)) return cashController.notFound(session.value, { at: "view", request: id.slice(0, 64) });
  const validation = cashValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return cashController.refuse(session.value, CashRefusal.InvalidRequest, validation.response, { at: "view", request: id });

  return cashController.get(session.value, id);
}

export const GET = utils.withErrorHandling(handler);
