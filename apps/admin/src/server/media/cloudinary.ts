import "server-only";
import { MEDIA_LIMITS, type MediaKind } from "@pulse/shared";
import { createHash } from "node:crypto";
import { env } from "../env";
import { ApiError } from "../http/errors";
import { logger } from "../logger";

/**
 * Minimal Cloudinary client (signed uploads, Admin API lookup, destroy,
 * rendition URLs) — avoids pulling the full SDK into serverless bundles.
 */

function creds() {
  const {
    CLOUDINARY_CLOUD_NAME: cloud,
    CLOUDINARY_API_KEY: key,
    CLOUDINARY_API_SECRET: secret,
  } = env();
  if (!cloud || !key || !secret) {
    throw new ApiError(
      503,
      "media_unconfigured",
      "Media storage isn't configured yet. Ask your IT Manager to add the Cloudinary keys.",
    );
  }
  return { cloud, key, secret };
}

export function isMediaConfigured(): boolean {
  const e = env();
  return Boolean(e.CLOUDINARY_CLOUD_NAME && e.CLOUDINARY_API_KEY && e.CLOUDINARY_API_SECRET);
}

/** Cloudinary signature: SHA-1 of sorted `k=v` pairs joined by `&`, followed by the API secret. */
export function signParams(params: Record<string, string | number>, secret: string): string {
  const toSign = Object.keys(params)
    .filter((k) => params[k] !== "" && params[k] !== undefined)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return createHash("sha1")
    .update(toSign + secret)
    .digest("hex");
}

export const mediaFolder = (propertyId: string) => `pulse/${propertyId}`;

/** Player-friendly transformations. Video is transcoded to H.264/AAC MP4, capped at 1080p. */
const T = {
  imageHd: "c_limit,w_1920,h_1920,q_auto:good,f_webp",
  imageSd: "c_limit,w_1280,h_1280,q_auto:good,f_webp",
  imageThumb: "c_fill,w_400,h_225,g_auto,q_auto,f_webp",
  videoHd: "c_limit,w_1920,h_1080,q_auto:good,vc_h264:main,ac_aac",
  videoSd: "c_limit,w_1280,h_720,q_auto:good,vc_h264:main,ac_aac",
  videoPoster: "so_1,c_limit,w_1920,h_1080,q_auto,f_jpg",
  videoThumb: "so_1,c_fill,w_400,h_225,q_auto,f_jpg",
};

export function signUpload(kind: MediaKind, propertyId: string) {
  const { cloud, key, secret } = creds();
  const params: Record<string, string | number> = {
    timestamp: Math.floor(Date.now() / 1000),
    folder: mediaFolder(propertyId),
    allowed_formats: MEDIA_LIMITS[kind].formats.join(","),
  };
  if (kind === "video") {
    // Pre-generate the renditions screens will download so the first play isn't slow.
    params.eager = `${T.videoHd}/mp4|${T.videoSd}/mp4`;
    params.eager_async = "true";
  }
  const fields: Record<string, string> = { api_key: key, signature: signParams(params, secret) };
  for (const [k, v] of Object.entries(params)) fields[k] = String(v);
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloud}/${kind}/upload`,
    fields,
    maxBytes: MEDIA_LIMITS[kind].maxBytes,
    formats: MEDIA_LIMITS[kind].formats,
  };
}

export interface RemoteResource {
  publicId: string;
  version: number;
  format: string;
  bytes: number;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  secureUrl: string;
  etag: string | null;
}

/** Look up an uploaded asset via the Admin API — the source of truth for size/format, never the client. */
export async function fetchResource(
  kind: MediaKind,
  publicId: string,
): Promise<RemoteResource | null> {
  const { cloud, key, secret } = creds();
  const url = `https://api.cloudinary.com/v1_1/${cloud}/resources/${kind}/upload/${publicId.split("/").map(encodeURIComponent).join("/")}`;
  const res = await fetch(url, {
    headers: { Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}` },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok)
    throw new ApiError(502, "media_provider_error", "Couldn't reach media storage. Try again.");
  const r = (await res.json()) as Record<string, unknown>;
  return {
    publicId: String(r.public_id),
    version: Number(r.version),
    format: String(r.format ?? "").toLowerCase(),
    bytes: Number(r.bytes ?? 0),
    width: typeof r.width === "number" ? r.width : null,
    height: typeof r.height === "number" ? r.height : null,
    durationSec: typeof r.duration === "number" ? Math.round(r.duration) : null,
    secureUrl: String(r.secure_url),
    etag: typeof r.etag === "string" ? r.etag : null,
  };
}

export async function destroyResource(kind: MediaKind, publicId: string): Promise<void> {
  const { cloud, key, secret } = creds();
  const params = {
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000),
    invalidate: "true",
  };
  const body = new URLSearchParams({
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
    api_key: key,
    signature: signParams(params, secret),
  });
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/${kind}/destroy`, {
    method: "POST",
    body,
  });
  if (!res.ok) logger.warn("cloudinary destroy failed", { publicId, status: res.status });
}

export function renditionUrls(kind: MediaKind, publicId: string, version: number) {
  const { cloud } = creds();
  const base = `https://res.cloudinary.com/${cloud}/${kind}/upload`;
  const v = `v${version}`;
  if (kind === "image") {
    return {
      hd: `${base}/${T.imageHd}/${v}/${publicId}`,
      sd: `${base}/${T.imageSd}/${v}/${publicId}`,
      poster: null,
      thumb: `${base}/${T.imageThumb}/${v}/${publicId}`,
    };
  }
  return {
    hd: `${base}/${T.videoHd}/${v}/${publicId}.mp4`,
    sd: `${base}/${T.videoSd}/${v}/${publicId}.mp4`,
    poster: `${base}/${T.videoPoster}/${v}/${publicId}.jpg`,
    thumb: `${base}/${T.videoThumb}/${v}/${publicId}.jpg`,
  };
}
