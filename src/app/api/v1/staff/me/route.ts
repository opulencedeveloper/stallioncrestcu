import { NextRequest } from "next/server";
import { Permission } from "@/lib/server/staff/enum";
import { staffController } from "@/lib/server/staff/controller";
import { staffValidator } from "@/lib/server/staff/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffMe);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireStaff(req, Permission.StaffHome);
  if (!session.valid) return session.response;

  const validation = staffValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return staffController.me(session.value);
}

export const GET = utils.withErrorHandling(handler);
