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

// One posted journal as staff see it before reversing it (D75): its
// entries, masked, and what a reversal would do to each account. Read
// only, audited.
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMemberRead);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.ReversalsRequest);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMemberReadAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const validation = reversalValidator.validateQuote(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return reversalController.refuse(session.value, ReversalRefusal.InvalidRequest, validation.response, { at: "quote" });

  return reversalController.quote(session.value, validation.value.reference);
}

export const GET = utils.withErrorHandling(handler);
