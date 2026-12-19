import { NextRequest } from "next/server";
import { jobController } from "@/lib/server/job/controller";
import { utils } from "@/lib/server/utils";
import { connectDB } from "@/lib/server/utils/db";
import { RateLimitBucket } from "@/lib/server/utils/enum";
import { rateLimiter } from "@/lib/server/utils/rate-limiter";

// For the host's scheduler (D49): runs whatever is due, or with ?jobs=
// only the jobs named (the walkthrough). GET too, because
// Vercel's scheduler calls with GET. No session, no CSRF token: cookies are
// ignored and the bearer secret is the only way in.
async function handler(req: NextRequest) {
  if (!jobController.isConfigured()) return utils.notFound();

  const limit = await rateLimiter.byClient(req, RateLimitBucket.Jobs);
  if (!limit.valid) return limit.response;

  if (!jobController.isAllowed(req)) return jobController.refuse();

  const names = jobController.jobsFrom(req);
  if (!names) return jobController.refuseJobs();

  await connectDB();

  return jobController.runDue(names);
}

export const GET = utils.withErrorHandling(handler);
export const POST = utils.withErrorHandling(handler);
