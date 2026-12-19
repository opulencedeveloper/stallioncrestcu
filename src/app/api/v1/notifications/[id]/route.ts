import { NextRequest } from "next/server";
import { notificationController } from "@/lib/server/notification/controller";
import { notificationValidator } from "@/lib/server/notification/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// One notification. Another member's answers like one that doesn't exist.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/notifications/[id]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Notifications);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = notificationValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return notificationController.get(session.value.memberId, (await params).id);
}

export const GET = utils.withErrorHandling(handler);
