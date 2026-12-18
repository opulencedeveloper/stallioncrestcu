import { NextRequest } from "next/server";
import { scheduleController } from "@/lib/server/schedule/controller";
import { scheduleValidator } from "@/lib/server/schedule/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// One schedule: its dates, what each one did, and the transfers it made.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/schedules/[id]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Schedules);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = scheduleValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return scheduleController.details(session.value.memberId, (await params).id);
}

export const GET = utils.withErrorHandling(handler);
