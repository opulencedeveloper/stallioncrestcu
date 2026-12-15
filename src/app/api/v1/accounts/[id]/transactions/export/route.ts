import { NextRequest } from "next/server";
import { transactionController } from "@/lib/server/transaction/controller";
import { transactionValidator } from "@/lib/server/transaction/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

async function handler(req: NextRequest, { params }: RouteContext<"/api/v1/accounts/[id]/transactions/export">) {
  const limit = await rateLimiter.byClient(req, RateLimitBucket.TransactionsExport);
  if (!limit.valid) return limit.response;

  await connectDB();

  const session = await auth.requireMember(req);
  if (!session.valid) return session.response;

  const validation = transactionValidator.validateFilters(Object.fromEntries(req.nextUrl.searchParams));
  if (!validation.valid) return validation.response;

  const { id } = await params;
  return transactionController.exportCsv(session.value.memberId, session.value.sessionId, id, validation.value);
}

export const GET = utils.withErrorHandling(handler);
