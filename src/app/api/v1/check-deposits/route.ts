import { NextRequest } from "next/server";
import { checkDepositController } from "@/lib/server/check-deposit/controller";
import { checkDepositValidator } from "@/lib/server/check-deposit/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";
import { idempotencyService } from "@/lib/server/idempotency/service";
import { transferController } from "@/lib/server/transfer/controller";
import { TransferRefusal, TransferRequestType } from "@/lib/server/transfer/enum";

// The member's own check deposits, newest first, with today's limit left.
async function getHandler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.CheckDeposits);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = checkDepositValidator.validateEmpty(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  return checkDepositController.list(session.value.memberId);
}

// Submit a mobile check deposit (MOV-013, D63). Moves no money yet, but
// counts towards the day's limit: every guard of a money route.
async function postHandler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.Transfers);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const memberLimit = await rateLimiter.byAccount(RateLimitBucket.TransfersAccount, session.value.memberId);
  if (!memberLimit.valid) return memberLimit.response;

  const key = idempotencyService.requireKey(req);
  if (!key.valid) return transferController.refuse(TransferRequestType.CheckDeposit, TransferRefusal.InvalidKey, session.value, key.response);

  const validation = checkDepositValidator.validateSubmit(await utils.parseJsonBody(req));
  if (!validation.valid) return transferController.refuse(TransferRequestType.CheckDeposit, TransferRefusal.InvalidRequest, session.value, validation.response);

  return checkDepositController.submit(validation.value, { ...session.value, key: key.value });
}

export const GET = utils.withErrorHandling(getHandler);
export const POST = utils.withErrorHandling(postHandler);
