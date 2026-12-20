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
import { idempotencyService } from "@/lib/server/idempotency/service";

// Sign a member out of every device (D73); nothing else changes.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/members/[publicId]/sessions/revoke">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMemberAccess);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.MemberSessionsRevoke);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffMemberAccessAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { publicId } = await params;
  const key = idempotencyService.requireKey(req);
  if (!key.valid) return staffMemberController.refuse(session.value, AuditAction.StaffMemberSessionsRevokeRefused, publicId, StaffMemberRefusal.InvalidKey, key.response);

  const validation = staffMemberValidator.validateRevoke(await utils.parseJsonBody(req));
  if (!validation.valid) return staffMemberController.refuse(session.value, AuditAction.StaffMemberSessionsRevokeRefused, publicId, StaffMemberRefusal.InvalidRequest, validation.response);

  return staffMemberController.revokeSessions(session.value, publicId, validation.value, key.value);
}

export const POST = utils.withErrorHandling(handler);
