import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { afterAll, beforeAll, beforeEach, inject, vi } from "vitest";

Object.assign(process.env, {
  NODE_ENV: "test",
  MONGODB_URI: inject("mongoUri"),
  MONGODB_DB: `signage_test_${process.pid}`,
  AUTH_SECRET: randomBytes(48).toString("base64"),
  AUTH_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  APP_URL: "http://localhost:3000",
  TRUSTED_PROXY_HOPS: "1",
});

/**
 * Auth.js is replaced by a stub whose `auth()` returns whichever session id the
 * test selected via `signInAs()`. Everything after that — session lookup in
 * MongoDB, idle timeout, role, property scope — runs for real.
 */
export const authState: { sid: string | null } = { sid: null };

vi.mock("@/auth", () => ({
  auth: vi.fn(async () => (authState.sid ? { sid: authState.sid, expires: "" } : null)),
  handlers: { GET: vi.fn(), POST: vi.fn() },
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

beforeAll(async () => {
  const { connectDb } = await import("@/server/db/connect");
  await connectDb();
  const models = await import("@/server/db/models");
  await Promise.all(
    Object.values(models)
      .filter((m) => typeof m === "function" && "syncIndexes" in m)
      .map((m) => (m as typeof mongoose.Model).syncIndexes()),
  );
});

beforeEach(async () => {
  authState.sid = null;
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(
    collections.filter((c) => !c.collectionName.startsWith("system.")).map((c) => c.deleteMany({})),
  );
});

afterAll(async () => {
  await mongoose.connection.db?.dropDatabase();
  const { disconnectDb } = await import("@/server/db/connect");
  await disconnectDb();
});
