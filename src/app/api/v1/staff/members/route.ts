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

// Member search (D67): a Member number, an email or a name prefix; audited.
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMemberSearch);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.MembersRead);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMemberSearchAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const validation = staffMemberValidator.validateSearch(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return staffMemberController.refuse(session.value, AuditAction.StaffMemberSearched, "", StaffMemberRefusal.InvalidQuery, validation.response);

  return staffMemberController.search(session.value, validation.value.q, validation.value.cursor);
}

export const GET = utils.withErrorHandling(handler);
