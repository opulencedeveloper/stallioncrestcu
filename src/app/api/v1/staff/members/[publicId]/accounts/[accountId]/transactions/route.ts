import { NextRequest } from "next/server";
import { AuditAction } from "@/lib/server/audit/enum";
import { Permission } from "@/lib/server/staff/enum";
import { StaffMemberRefusal } from "@/lib/server/staff-member/enum";
import { staffMemberController } from "@/lib/server/staff-member/controller";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";
import { transactionValidator } from "@/lib/server/transaction/validator";

// The account's history (D68): the member's own search, filters and paging; audited with the filter kinds, never the text.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/members/[publicId]/accounts/[accountId]/transactions">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMemberRead);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.MembersRead);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMemberReadAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { publicId, accountId } = await params;
  const validation = transactionValidator.validateQuery(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return staffMemberController.refuse(session.value, AuditAction.StaffMemberHistoryViewed, publicId, StaffMemberRefusal.InvalidRequest, validation.response);

  return staffMemberController.transactions(session.value, publicId, accountId, validation.value);
}

export const GET = utils.withErrorHandling(handler);
