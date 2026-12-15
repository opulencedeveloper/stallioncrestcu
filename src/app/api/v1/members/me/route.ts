import { NextRequest } from "next/server";
import { memberController } from "@/lib/server/member/controller";
import { memberValidator } from "@/lib/server/member/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Me);
  if (!limit.valid) return limit.response;

  const validation = memberValidator.validateMeQuery(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  return memberController.me(session.value.memberId);
}

export const GET = utils.withErrorHandling(handler);
