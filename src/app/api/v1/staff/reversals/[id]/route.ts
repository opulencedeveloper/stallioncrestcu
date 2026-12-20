import { NextRequest } from "next/server";
import { reversalController } from "@/lib/server/reversal/controller";
import { ReversalRefusal } from "@/lib/server/reversal/enum";
import { reversalValidator } from "@/lib/server/reversal/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// One reversal request with its journal (D75). Read only, audited.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/reversals/[id]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMemberRead);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.ReversalsRequest);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMemberReadAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { id } = await params;
  if (!reversalValidator.isRequestId(id)) return reversalController.notFound(session.value, { at: "view", request: id.slice(0, 64) });
  const validation = reversalValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return reversalController.refuse(session.value, ReversalRefusal.InvalidRequest, validation.response, { at: "view", request: id });

  return reversalController.get(session.value, id);
}

export const GET = utils.withErrorHandling(handler);
