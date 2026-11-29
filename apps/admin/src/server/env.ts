import "server-only";
import { z } from "zod";

const base64Key32 = z
  .string()
  .refine((v) => Buffer.from(v, "base64").length === 32, "Must be 32 random bytes, base64 encoded");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),
  MONGODB_DB: z.string().min(1).default("pulse"),
  /** Auth.js cookie/JWT encryption secret. */
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  /** AES-256-GCM key for secrets at rest (TOTP seeds). */
  AUTH_ENCRYPTION_KEY: base64Key32,
  /** Public origin of the CMS, used to build invite/reset links. */
  APP_URL: z.url().default("http://localhost:3000"),
  /** Shared secret for /api/cron/* (Vercel Cron or a system cron on Lightsail). */
  CRON_SECRET: z.string().min(24).optional(),
  AUDIT_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(365),
  /** Media storage. Optional so the CMS boots without it; media endpoints return 503 until set. */
  CLOUDINARY_CLOUD_NAME: z.string().min(1).optional(),
  CLOUDINARY_API_KEY: z.string().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().min(1).optional(),
  /** Ably API key ("appId.keyId:secret") with publish + subscribe capability. Optional: without it screens poll every 60s. */
  ABLY_API_KEY: z
    .string()
    .regex(/^[\w-]+\.[\w-]+:[\w/+=-]+$/, "Expected an Ably key like appId.keyId:secret")
    .optional(),
  /** S3-compatible storage for player APKs (AWS S3, Lightsail Object Storage, Cloudflare R2…). */
  S3_BUCKET: z.string().min(3).optional(),
  S3_REGION: z.string().min(2).default("us-east-1"),
  /** Custom endpoint for non-AWS providers (R2, MinIO). Leave empty for AWS S3 / Lightsail buckets. */
  S3_ENDPOINT: z.url().optional(),
  S3_ACCESS_KEY_ID: z.string().min(8).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(16).optional(),
  S3_FORCE_PATH_STYLE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  /** Bearer token CI uses to upload/register APK releases (>= 32 chars). */
  RELEASE_UPLOAD_TOKEN: z.string().min(32).optional(),
  /**
   * Identifies the CMS to MET Norway's weather API (required by their terms):
   * app name plus a contact URL or e-mail. Defaults to "PulseDigitalSignage/1.0 <APP_URL>".
   */
  WEATHER_USER_AGENT: z.string().min(8).max(200).optional(),
  /** Shown on the public /privacy page (Play Store listing link). */
  PRIVACY_CONTROLLER_NAME: z
    .string()
    .min(2)
    .max(200)
    .default("The organisation operating this system"),
  PRIVACY_CONTACT_EMAIL: z.email().optional(),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  /** Number of reverse proxies in front of the app (Vercel/nginx) for client-IP extraction. */
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

/** Validated environment. Lazy so `next build` doesn't require runtime secrets. */
export function env(): Env {
  if (cached) return cached;
  // `KEY=` in a .env file means "not set", not "empty value".
  const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** Test helper: forget the cached env after mutating process.env. */
export function resetEnvCache() {
  cached = undefined;
}
