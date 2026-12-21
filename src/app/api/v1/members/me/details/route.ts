import { NextRequest } from "next/server";
import { memberController } from "@/lib/server/member/controller";
import { memberValidator } from "@/lib/server/member/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// The member's own details, the last 4 of the identity number only (D99).
async function read(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Me);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = memberValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return memberController.details(session.value.memberId);
}

// "Finish your details" for a member from before Phase 7B (D98).
async function add(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.MemberDetails);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;
  const { memberId, sessionId } = session.value;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.MemberDetailsAccount, memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const validation = memberValidator.validateIdentity(await utils.parseJsonBody(req));
  if (!validation.valid) return validation.response;

  return memberController.addDetails(memberId, sessionId, validation.value);
}

export const GET = utils.withErrorHandling(read);
export const POST = utils.withErrorHandling(add);
