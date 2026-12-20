import { NextRequest } from "next/server";
import { disputeController } from "@/lib/server/dispute/controller";
import { DisputeRefusal } from "@/lib/server/dispute/enum";
import { disputeValidator } from "@/lib/server/dispute/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";
import { Permission } from "@/lib/server/staff/enum";

// The open disputes, oldest first (D77). compliance_admin only.
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffDisputes);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.DisputesResolve);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffDisputesAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const validation = disputeValidator.validateCursor(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return disputeController.refuse({ staff: session.value }, DisputeRefusal.InvalidRequest, validation.response, { at: "list" });

  return disputeController.queue(session.value, validation.value.cursor);
}

export const GET = utils.withErrorHandling(handler);
