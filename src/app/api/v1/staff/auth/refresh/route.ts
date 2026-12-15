import { NextRequest } from "next/server";
import { staffController } from "@/lib/server/staff/controller";
import { staffValidator } from "@/lib/server/staff/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const limit = await rateLimiter.byClient(req, RateLimitBucket.StaffRefresh);
  if (!limit.valid) return limit.response;

  const validation = staffValidator.validateEmpty(await utils.parseOptionalJsonBody(req));
  if (!validation.valid) return validation.response;

  await connectDB();

  return staffController.refresh(req);
}

export const POST = utils.withErrorHandling(handler);
