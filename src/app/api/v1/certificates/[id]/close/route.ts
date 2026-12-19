import { NextRequest } from "next/server";
import { certificateController } from "@/lib/server/certificate/controller";
import { certificateValidator } from "@/lib/server/certificate/validator";
import { idempotencyService } from "@/lib/server/idempotency/service";
import { transferController } from "@/lib/server/transfer/controller";
import { TransferRefusal, TransferRequestType } from "@/lib/server/transfer/enum";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// Close the whole certificate early, or at or after maturity (D62). Moves
// money.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/certificates/[id]/close">) {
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
  if (!key.valid) return transferController.refuse(TransferRequestType.CertificateClose, TransferRefusal.InvalidKey, session.value, key.response);

  const validation = certificateValidator.validateClose(await utils.parseJsonBody(req));
  if (!validation.valid) return transferController.refuse(TransferRequestType.CertificateClose, TransferRefusal.InvalidRequest, session.value, validation.response);

  return certificateController.close((await params).id, validation.value, { ...session.value, key: key.value });
}

export const POST = utils.withErrorHandling(handler);
