import { NextRequest } from "next/server";
import { notificationController } from "@/lib/server/notification/controller";
import { notificationValidator } from "@/lib/server/notification/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.Notifications);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = notificationValidator.validateMarkAll(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return notificationController.markAllRead(session.value.memberId, validation.value.through);
}

export const POST = utils.withErrorHandling(handler);
