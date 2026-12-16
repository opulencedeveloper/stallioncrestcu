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

// Before the cut-off of its business day. Ends the hold.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/transfers/[reference]/cancel">) {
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
  if (!key.valid) return transferController.refuse(TransferRequestType.Cancel, TransferRefusal.InvalidKey, session.value, key.response);

  const validation = transferValidator.validateEmpty(await utils.parseOptionalJsonBody(req));
  if (!validation.valid) return transferController.refuse(TransferRequestType.Cancel, TransferRefusal.InvalidRequest, session.value, validation.response);

  return externalTransferController.cancel((await params).reference, { ...session.value, key: key.value });
}

export const POST = utils.withErrorHandling(handler);
