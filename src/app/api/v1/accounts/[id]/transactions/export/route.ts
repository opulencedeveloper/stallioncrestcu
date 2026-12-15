import { NextRequest, NextResponse } from "next/server";
import config from "@/lib/server/config";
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

// This address is a plain link, so a browser can open it itself. A refusal
// then goes on to the account page, which asks for sign-in, says "not
// found" or explains, instead of showing raw JSON. Our own code and every
// other client get the plain answer.
async function pageOrFile(req: NextRequest, context: RouteContext<"/api/v1/accounts/[id]/transactions/export">) {
  const response = await handler(req, context);
  if (response.ok || req.headers.get("sec-fetch-dest") !== "document") return response;
  const { id } = await context.params;
  const page = new URL(`/accounts/${encodeURIComponent(id)}${req.nextUrl.search}`, config.app.url);
  if (response.status !== 401 && response.status !== 404) page.searchParams.set("exportFailed", "1");
  return NextResponse.redirect(page, 303);
}

export const GET = utils.withErrorHandling(pageOrFile);
