/**
 * Playwright web server: an in-memory MongoDB, the seed script, then the
 * production build (`next start`). Run `pnpm build` first.
 * Nothing touches a real database or any external service.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryServer } from "mongodb-memory-server";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = process.env.E2E_PORT ?? "3100";
const url = `http://localhost:${port}`;

const mongo = await MongoMemoryServer.create();
const { NODE_ENV: _ignored, ...inherited } = process.env;
const env = {
  ...inherited,
  MONGODB_URI: mongo.getUri(),
  MONGODB_DB: "pulse_e2e",
  AUTH_SECRET: randomBytes(48).toString("base64"),
  AUTH_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  APP_URL: url,
  AUTH_URL: url,
  TRUSTED_PROXY_HOPS: "0",
  SEED_SUPER_ADMIN_EMAIL: "admin@e2e.local",
  SEED_SUPER_ADMIN_PASSWORD: "e2e super admin password",
  SEED_DEMO_PASSWORD: "e2e demo password",
  // Realtime, media and storage stay unconfigured: screens fall back to polling.
  ABLY_API_KEY: "",
  CLOUDINARY_CLOUD_NAME: "",
  S3_BUCKET: "",
  NEXT_PUBLIC_SENTRY_DSN: "",
  SENTRY_DSN: "",
};

// Async on purpose: a blocking exec would stall the in-memory mongod, whose output this process drains.
const seed = spawn(
  process.execPath,
  ["--conditions=react-server", "--import", "tsx", "scripts/seed.ts"],
  { cwd: root, env, stdio: "inherit" },
);
const [seedCode] = await once(seed, "exit");
if (seedCode !== 0) {
  await mongo.stop();
  throw new Error(`seed failed (exit ${seedCode})`);
}

const next = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "-p", port], {
  cwd: root,
  env,
  stdio: "inherit",
});

let stopping = false;
async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  next.kill();
  await mongo.stop();
  process.exit(code);
}
next.on("exit", (code) => void stop(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => void stop(0));
