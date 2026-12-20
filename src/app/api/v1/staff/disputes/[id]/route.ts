import { NextRequest } from "next/server";
import { disputeController } from "@/lib/server/dispute/controller";
import { disputeValidator } from "@/lib/server/dispute/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";
import { Permission } from "@/lib/server/staff/enum";

// One dispute with the member, the entries and its history (D77).
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/disputes/[id]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffDisputes);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.DisputesResolve);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffDisputesAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { id } = await params;
  if (!disputeValidator.isDisputeId(id)) return disputeController.notFound({ staff: session.value }, { at: "get", dispute: id.slice(0, 64) });

  return disputeController.staffGet(session.value, id);
}

export const GET = utils.withErrorHandling(handler);
