import { NextRequest } from "next/server";
import { pastActivityController } from "@/lib/server/past-activity/controller";
import { PastActivityRefusal } from "@/lib/server/past-activity/enum";
import { pastActivityValidator } from "@/lib/server/past-activity/validator";
import { Permission } from "@/lib/server/staff/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The Manager is done adding past activity to an account (owner,
// 2026-12-25): the interest and fee jobs take it back. Doing it twice
// changes nothing.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/staff/members/[publicId]/past-activity/finish">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffPastActivity);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.PastActivityPost);
  if (!session.valid) return session.response;

  const { publicId } = await params;
  const validation = pastActivityValidator.validateFinish(await utils.parseJsonBody(req));
  if (!validation.valid) return pastActivityController.refuse(session.value, publicId, PastActivityRefusal.InvalidRequest, validation.response);

  return pastActivityController.finish(session.value, publicId, validation.value);
}

export const POST = utils.withErrorHandling(handler);
