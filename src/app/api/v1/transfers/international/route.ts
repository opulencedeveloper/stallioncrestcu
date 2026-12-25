import { NextRequest } from "next/server";
import { idempotencyService } from "@/lib/server/idempotency/service";
import { internationalTransferController } from "@/lib/server/international/controller";
import { internationalTransferValidator } from "@/lib/server/international/validator";
import { transferController } from "@/lib/server/transfer/controller";
import { TransferKind, TransferRefusal } from "@/lib/server/transfer/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// To a bank abroad (owner, 2026-12-25). Puts money on hold; the jobs move
// it. Simulated: no money leaves the app.
async function send(req: NextRequest) {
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
  if (!key.valid) return transferController.refuse(TransferKind.International, TransferRefusal.InvalidKey, session.value, key.response);

  const validation = internationalTransferValidator.validateTransfer(await utils.parseJsonBody(req));
  if (!validation.valid) return transferController.refuse(TransferKind.International, TransferRefusal.InvalidRequest, session.value, validation.response);

  return internationalTransferController.submit(validation.value, { ...session.value, key: key.value });
}

export const POST = utils.withErrorHandling(send);
