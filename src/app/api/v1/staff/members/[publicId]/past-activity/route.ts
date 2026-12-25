import { NextRequest } from "next/server";
import { idempotencyService } from "@/lib/server/idempotency/service";
import { pastActivityController } from "@/lib/server/past-activity/controller";
import { PastActivityRefusal } from "@/lib/server/past-activity/enum";
import { pastActivityValidator } from "@/lib/server/past-activity/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Past activity a Manager adds to a member's history (owner, 2026-12-25).
// GET: the member's open checking and savings, each with the first date an
// entry can have. POST: one entry, a balanced journal on that date.
async function read(req: NextRequest, { params }: RouteContext<"/api/v1/staff/members/[publicId]/past-activity">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffPastActivity);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.PastActivityPost);
  if (!session.valid) return session.response;

  const { publicId } = await params;
  const validation = pastActivityValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return pastActivityController.refuse(session.value, publicId, PastActivityRefusal.InvalidRequest, validation.response);
  return pastActivityController.form(session.value, publicId);
}

// Changes a balance: an Idempotency-Key scoped to this staff member.
async function post(req: NextRequest, { params }: RouteContext<"/api/v1/staff/members/[publicId]/past-activity">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffPastActivity);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.PastActivityPost);
  if (!session.valid) return session.response;

  const staffLimit = await rateLimiter.byAccount(RateLimitBucket.StaffPastActivityAccount, session.value.staffId);
  if (!staffLimit.valid) return staffLimit.response;

  const { publicId } = await params;
  const key = idempotencyService.requireKey(req);
  if (!key.valid) return pastActivityController.refuse(session.value, publicId, PastActivityRefusal.InvalidKey, key.response);

  const validation = pastActivityValidator.validatePost(await utils.parseJsonBody(req));
  if (!validation.valid) return pastActivityController.refuse(session.value, publicId, PastActivityRefusal.InvalidRequest, validation.response);

  return pastActivityController.post(session.value, publicId, validation.value, key.value);
}

export const GET = utils.withErrorHandling(read);
export const POST = utils.withErrorHandling(post);
