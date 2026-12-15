// Once, when the server starts: collections and unique indexes exist before
// the first request (see database-setup.ts). If MongoDB isn't reachable yet,
// the first request connects and prepares it instead, and fails until then.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { connectDB } = await import("./lib/server/utils/db");
  const { logger } = await import("./lib/server/utils/logger");
  try {
    await connectDB();
  } catch (error) {
    logger.error("The database could not be prepared at startup", error);
  }
}
