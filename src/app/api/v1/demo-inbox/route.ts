import { NextRequest } from "next/server";
import { demoInboxController } from "@/lib/server/demo-inbox/controller";
import { demoInboxValidator } from "@/lib/server/demo-inbox/validator";
import { utils } from "@/lib/server/utils";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.DemoInbox);
  if (!limit.valid) return limit.response;

  const validation = demoInboxValidator.validateListQuery(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  await connectDB();

  return demoInboxController.list(req);
}

export const GET = utils.withErrorHandling(handler);
