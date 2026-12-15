import { NextRequest } from "next/server";
import { accountController } from "@/lib/server/account/controller";
import { accountValidator } from "@/lib/server/account/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/accounts/[id]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Accounts);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = accountValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  const { id } = await params;
  return accountController.get(session.value.memberId, id);
}

export const GET = utils.withErrorHandling(handler);
