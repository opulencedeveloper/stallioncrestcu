import { NextRequest } from "next/server";
import { staffController } from "@/lib/server/staff/controller";
import { staffValidator } from "@/lib/server/staff/validator";
import { utils } from "@/lib/server/utils";
import { auth } from "@/lib/server/utils/auth";
import { connectDB } from "@/lib/server/utils/db";

// No rate limit: signing out only ever ends the caller's own session.
async function handler(req: NextRequest) {
  const csrf = auth.verifyCsrf(req);
  if (!csrf.valid) return csrf.response;

  const validation = staffValidator.validateEmpty(await utils.parseOptionalJsonBody(req));
  if (!validation.valid) return validation.response;

  await connectDB();

  return staffController.signOut(req);
}

export const POST = utils.withErrorHandling(handler);
