import { NextRequest } from "next/server";
import { externalTransferController } from "@/lib/server/external-transfer/controller";
import { idempotencyService } from "@/lib/server/idempotency/service";
import { transferController } from "@/lib/server/transfer/controller";
import { TransferRefusal, TransferRequestType } from "@/lib/server/transfer/enum";
import { transferValidator } from "@/lib/server/transfer/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// To or from the member's account at another bank (MOV-007). Puts money on
// hold; the jobs move it. Simulated: no money leaves the credit union.
async function handler(req: NextRequest) {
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
  if (!key.valid) return transferController.refuse(TransferRequestType.External, TransferRefusal.InvalidKey, session.value, key.response);

  const validation = transferValidator.validateExternal(await utils.parseJsonBody(req));
  if (!validation.valid) return transferController.refuse(TransferRequestType.External, TransferRefusal.InvalidRequest, session.value, validation.response);

  return externalTransferController.submit(validation.value, { ...session.value, key: key.value });
}

export const POST = utils.withErrorHandling(handler);
