import { NextRequest } from "next/server";
import { AuditAction } from "@/lib/server/audit/enum";
import { Permission } from "@/lib/server/staff/enum";
import { StaffMemberRefusal } from "@/lib/server/staff-member/enum";
import { staffMemberController } from "@/lib/server/staff-member/controller";
import { staffMemberValidator } from "@/lib/server/staff-member/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// A monthly statement (D68), the same as the member's; audited.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/members/[publicId]/accounts/[accountId]/statements/[period]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMemberRead);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.MembersRead);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMemberReadAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { publicId, accountId, period } = await params;
  const validation = staffMemberValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return staffMemberController.refuse(session.value, AuditAction.StaffMemberStatementViewed, publicId, StaffMemberRefusal.InvalidRequest, validation.response);

  return staffMemberController.statement(session.value, publicId, accountId, period);
}

export const GET = utils.withErrorHandling(handler);
