import { NextRequest } from "next/server";
import { disputeController } from "@/lib/server/dispute/controller";
import { disputeValidator } from "@/lib/server/dispute/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// One of the member's own disputes; another member's is not found.
async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/disputes/[id]">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.Disputes);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const { id } = await params;
  if (!disputeValidator.isDisputeId(id)) return disputeController.notFound({ member: session.value }, { at: "get", dispute: id.slice(0, 64) });

  return disputeController.get(session.value, id);
}

export const GET = utils.withErrorHandling(handler);
