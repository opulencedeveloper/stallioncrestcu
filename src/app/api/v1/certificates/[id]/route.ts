import { NextRequest } from "next/server";
import { accountValidator } from "@/lib/server/account/validator";
import { certificateController } from "@/lib/server/certificate/controller";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// A certificate's own page (D60). Another member's answers 404.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/certificates/[id]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Certificates);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = accountValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return certificateController.get(session.value.memberId, (await params).id);
}

export const GET = utils.withErrorHandling(handler);
