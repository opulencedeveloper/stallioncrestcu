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

// What the cash form needs (D108): the member's open checking and savings
// with their available balances and the cash already posted today. Takes no
// amount. Read only, audited.
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMemberRead);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.CashPost);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMemberReadAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const validation = cashValidator.validateQuote(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return cashController.refuse(session.value, CashRefusal.InvalidRequest, validation.response, { at: "quote" });

  return cashController.quote(session.value, validation.value.member);
}

export const GET = utils.withErrorHandling(handler);
