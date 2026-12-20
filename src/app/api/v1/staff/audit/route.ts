import { NextRequest } from "next/server";
import { auditLogController } from "@/lib/server/audit-log/controller";
import { AuditViewRefusal } from "@/lib/server/audit-log/enum";
import { auditLogValidator } from "@/lib/server/audit-log/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The audit log, newest first (D78): support their own actions,
// compliance_admin all. Read only: this route has no write.
async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffAudit);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, [Permission.AuditReadOwn, Permission.AuditReadAll]);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffAuditAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const params = Object.fromEntries(req.nextUrl.searchParams);
  const validation = auditLogValidator.validateQuery({ ...params, ...(params.cursor !== undefined && { cursor: Number(params.cursor) }) });
  if (!validation.valid) return auditLogController.refuse(session.value, AuditViewRefusal.InvalidRequest, validation.response);

  return auditLogController.page(session.value, validation.value);
}

export const GET = utils.withErrorHandling(handler);
