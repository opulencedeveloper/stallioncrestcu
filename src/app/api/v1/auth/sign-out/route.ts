import { NextRequest } from "next/server";
import { authController } from "@/lib/server/auth/controller";
import { authValidator } from "@/lib/server/auth/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";

// No rate limit: signing out only ever ends the caller's own session.
async function handler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const validation = authValidator.validateEmpty(await utils.parseOptionalJsonBody(req));
  if (!validation.valid) return validation.response;

  await connectDB();

  return authController.signOut(req);
}

export const POST = utils.withErrorHandling(handler);
