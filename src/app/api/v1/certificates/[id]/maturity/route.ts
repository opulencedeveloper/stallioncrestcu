import { NextRequest } from "next/server";
import { certificateController } from "@/lib/server/certificate/controller";
import { certificateValidator } from "@/lib/server/certificate/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// What happens at maturity, until the day before (D61). Moves no money.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/certificates/[id]/maturity">) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.CertificateChanges);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.CertificateChangesAccount, session.value.memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const validation = certificateValidator.validateChoice(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return certificateController.changeChoice(session.value.memberId, session.value.sessionId, (await params).id, validation.value);
}

export const PUT = utils.withErrorHandling(handler);
