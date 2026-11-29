import "server-only";
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env } from "../env";
import { ApiError } from "../http/errors";

/**
 * Private, S3-compatible bucket for player APKs (AWS S3, Lightsail Object
 * Storage, Cloudflare R2, MinIO). Nothing is public: uploads and downloads go
 * through short-lived presigned URLs.
 */
let client: S3Client | null | undefined;

function s3(): { c: S3Client; bucket: string } {
  const e = env();
  if (!e.S3_BUCKET || !e.S3_ACCESS_KEY_ID || !e.S3_SECRET_ACCESS_KEY) {
    throw new ApiError(
      503,
      "storage_unconfigured",
      "APK storage isn't configured (S3_* settings).",
    );
  }
  client ??= new S3Client({
    region: e.S3_REGION,
    endpoint: e.S3_ENDPOINT,
    forcePathStyle: e.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY },
  });
  return { c: client, bucket: e.S3_BUCKET };
}

export function storageConfigured(): boolean {
  const e = env();
  return Boolean(e.S3_BUCKET && e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY);
}

export async function presignPut(key: string, contentType: string, ttlSec = 15 * 60) {
  const { c, bucket } = s3();
  const url = await getSignedUrl(
    c,
    new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }),
    { expiresIn: ttlSec },
  );
  return {
    url,
    headers: { "content-type": contentType },
    expiresAt: new Date(Date.now() + ttlSec * 1000),
  };
}

export async function presignGet(key: string, filename: string, ttlSec = 10 * 60) {
  const { c, bucket } = s3();
  const url = await getSignedUrl(
    c,
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
      ResponseContentType: "application/vnd.android.package-archive",
      ResponseContentDisposition: `attachment; filename="${filename.replace(/[^\w.-]/g, "_")}"`,
    }),
    { expiresIn: ttlSec },
  );
  return { url, expiresAt: new Date(Date.now() + ttlSec * 1000) };
}

/** Size of an uploaded object, or null if it doesn't exist. */
export async function headObject(key: string): Promise<{ bytes: number } | null> {
  const { c, bucket } = s3();
  try {
    const r = await c.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return { bytes: Number(r.ContentLength ?? 0) };
  } catch (err) {
    const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404 || status === 403) return null;
    throw err;
  }
}

/** Test helper. */
export function resetStorageClient() {
  client = undefined;
}
