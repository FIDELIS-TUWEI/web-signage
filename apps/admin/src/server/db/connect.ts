import "server-only";
import mongoose from "mongoose";
import { env } from "../env";
import { logger } from "../logger";

/**
 * Serverless-safe cached connection. Each warm lambda (or the single long-lived
 * Lightsail process) reuses one connection pool instead of opening one per request.
 */
interface Cache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

const globalForMongoose = globalThis as unknown as { __mongoose?: Cache };
const cache: Cache = (globalForMongoose.__mongoose ??= { conn: null, promise: null });

// Unknown filter paths are dropped. Injection safety comes from Zod: every
// request value is parsed into primitives before it reaches a query, so no
// user-supplied object (e.g. {"$ne": ""}) can become an operator.
mongoose.set("strictQuery", true);

export async function connectDb(): Promise<typeof mongoose> {
  if (cache.conn && mongoose.connection.readyState === 1) return cache.conn;
  if (!cache.promise) {
    const { MONGODB_URI, MONGODB_DB } = env();
    cache.promise = mongoose
      .connect(MONGODB_URI, {
        dbName: MONGODB_DB,
        maxPoolSize: 10,
        minPoolSize: 0,
        serverSelectionTimeoutMS: 8000,
        socketTimeoutMS: 30000,
        // Indexes are created by `pnpm db:indexes` / the seed script, not on every cold start.
        autoIndex: env().NODE_ENV !== "production",
      })
      .then((m) => {
        logger.info("mongodb connected", { db: MONGODB_DB });
        return m;
      })
      .catch((err: unknown) => {
        cache.promise = null;
        logger.error("mongodb connection failed", { err });
        throw err;
      });
  }
  cache.conn = await cache.promise;
  return cache.conn;
}

/** Test helper. */
export async function disconnectDb() {
  await mongoose.disconnect();
  cache.conn = null;
  cache.promise = null;
}
