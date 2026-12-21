import mongoose, { ClientSession } from "mongoose";
import { clock } from "../clock/service";
import config from "../config";
import { prepareDatabase } from "./database-setup";
import { logger } from "./logger";

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

declare global {
  var mongooseCache: MongooseCache | undefined;
}

// Against operator injection: query filters given as objects can't carry
// "$" operators from user input (sanitizeFilter), and fields not in a
// schema are ignored in filters (strictQuery). Set once, before any model
// is used (CONVENTIONS.md §5).
mongoose.set("sanitizeFilter", true);
mongoose.set("strictQuery", true);

// Cached on `global` so hot reloads and warm serverless invocations reuse
// one connection pool instead of opening a new one per request.
const cached: MongooseCache = (global.mongooseCache ??= { conn: null, promise: null });

// `prepare: false` leaves out creating missing collections and indexes: for
// read-only scripts (ledger:verify), and for the walkthrough reset, which
// empties the database first and prepares it after.
export async function connectDB({ prepare = true }: { prepare?: boolean } = {}) {
  if (cached.conn) {
    await clock.refresh();
    return cached.conn;
  }

  cached.promise ??= mongoose
    .connect(config.db.uri, {
      dbName: config.db.name,
      bufferCommands: false,
      // Built once below, before anything is read or written, instead of in
      // the background: a transaction must never meet a missing collection.
      autoCreate: false,
      autoIndex: false,
      serverSelectionTimeoutMS: config.db.serverSelectionTimeoutMs,
    })
    .then(async (instance) => {
      instance.connection.on("error", (error) => logger.error("MongoDB connection error", error));
      instance.connection.on("disconnected", () => logger.warn("MongoDB disconnected"));
      try {
        if (prepare) await prepareDatabase();
      } catch (error) {
        // No half-ready connection: the next call starts over.
        await instance.disconnect();
        throw error;
      }
      return instance;
    });

  try {
    cached.conn = await cached.promise;
    await clock.refresh();
  } catch (error) {
    cached.promise = null;
    throw error;
  }

  return cached.conn;
}

export async function disconnectDB() {
  if (!cached.conn) return;
  await cached.conn.disconnect();
  cached.conn = null;
  cached.promise = null;
}

interface WithTransactionOptions {
  // Errors that mean "someone else wrote first; try again from the start",
  // such as a ledger version conflict. Retried with jitter up to
  // `retries` times; anything else is thrown at once.
  isRetryable?: (error: unknown) => boolean;
  retries?: number;
  maxDelayMs?: number;
}

// Runs fn in one MongoDB transaction (snapshot reads, majority writes):
// everything it writes commits together or not at all. The driver already
// retries transient transaction errors; this adds a bounded retry for
// application-level conflicts (CONVENTIONS.md §8, C10).
export async function withTransaction<T>(
  fn: (session: ClientSession) => Promise<T>,
  { isRetryable, retries = config.db.transactionRetries, maxDelayMs = Infinity }: WithTransactionOptions = {},
): Promise<T> {
  await connectDB();
  for (let attempt = 0; ; attempt++) {
    const session = await mongoose.startSession();
    try {
      let result: T | undefined;
      await session.withTransaction(
        async () => {
          result = await fn(session);
        },
        { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } },
      );
      return result as T;
    } catch (error) {
      if (!isRetryable?.(error) || attempt >= retries) throw error;
      const delay = Math.min(config.db.transactionRetryBaseMs * 2 ** attempt, maxDelayMs) * (0.5 + Math.random());
      await new Promise((resolve) => setTimeout(resolve, delay));
    } finally {
      await session.endSession();
    }
  }
}
