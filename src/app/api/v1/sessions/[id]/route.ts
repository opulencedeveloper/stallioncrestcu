import { NextRequest } from "next/server";
import { sessionController } from "@/lib/server/session/controller";
import { sessionValidator } from "@/lib/server/session/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/sessions/[id]">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.Sessions);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = sessionValidator.validateParams(await params);
  if (!validation.valid) return validation.response;

  return sessionController.revoke(validation.value.id, session.value);
}

export const DELETE = utils.withErrorHandling(handler);
