import "server-only";
import type { AppReleaseDTO, DownloadLinkDTO, LatestReleaseDTO, UploadUrlDTO } from "@pulse/shared";
import { createHmac } from "node:crypto";
import { Types } from "mongoose";
import { type AuditActor, recordAudit, SYSTEM_ACTOR } from "../audit/audit";
import { safeEqual } from "../crypto";
import { AppRelease, type AppReleaseDoc } from "../db/models";
import { env } from "../env";
import { ApiError, isDuplicateKeyError } from "../http/errors";
import { headObject, presignGet, presignPut } from "../storage/s3";

/** Who is acting: a signed-in admin or the CI pipeline (RELEASE_UPLOAD_TOKEN). */
export interface ReleaseActor {
  actor: AuditActor;
  requestId?: string | null;
  ip?: string | null;
}

export const CI_ACTOR: AuditActor = { type: "system", id: null, label: "ci" };
const PUBLIC_LINK_TTL_MS = 30 * 60_000;

function toDTO(r: AppReleaseDoc): AppReleaseDTO {
  return {
    id: r._id.toHexString(),
    versionName: r.versionName,
    versionCode: r.versionCode,
    sha256: r.sha256,
    bytes: r.bytes,
    releaseNotes: r.releaseNotes ?? "",
    mandatory: Boolean(r.mandatory),
    withdrawn: Boolean(r.withdrawnAt),
    createdAt: (r as unknown as { createdAt: Date }).createdAt.toISOString(),
    createdBy: r.createdBy ?? "ci",
  };
}

const fileName = (r: { versionName: string; versionCode: number }) =>
  `pulse-signage-player-${r.versionName}-${r.versionCode}.apk`;
const audit = (
  who: ReleaseActor,
  action: string,
  r: { _id?: Types.ObjectId; versionName: string; versionCode: number },
  meta?: Record<string, unknown>,
) =>
  recordAudit({
    actor: who.actor,
    action,
    entity: {
      type: "app_release",
      id: r._id ?? null,
      label: `${r.versionName} (${r.versionCode})`,
    },
    meta,
    requestId: who.requestId,
    ip: who.ip,
  });

/** Constant-time check of the CI bearer token. */
export function isCiRequest(req: Request): boolean {
  const expected = env().RELEASE_UPLOAD_TOKEN;
  const m = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "");
  return Boolean(expected && m && safeEqual(m[1]!, expected));
}

export async function listReleases(): Promise<AppReleaseDTO[]> {
  const docs = await AppRelease.find({})
    .sort({ versionCode: -1 })
    .limit(100)
    .lean<AppReleaseDoc[]>();
  return docs.map(toDTO);
}

export async function createUploadUrl(input: {
  versionCode: number;
  versionName: string;
}): Promise<UploadUrlDTO> {
  if (await AppRelease.exists({ versionCode: input.versionCode }))
    throw ApiError.conflict(`Version code ${input.versionCode} is already registered`);
  const storageKey = `player/apk/${fileName(input)}`;
  const put = await presignPut(storageKey, "application/vnd.android.package-archive");
  return {
    storageKey,
    uploadUrl: put.url,
    headers: put.headers,
    expiresAt: put.expiresAt.toISOString(),
  };
}

/** Register an uploaded APK after verifying it really is in the bucket at the declared size. */
export async function registerRelease(
  who: ReleaseActor,
  input: {
    versionCode: number;
    versionName: string;
    storageKey: string;
    sha256: string;
    bytes: number;
    releaseNotes: string;
    mandatory: boolean;
  },
): Promise<AppReleaseDTO> {
  const obj = await headObject(input.storageKey);
  if (!obj) throw ApiError.badRequest("Upload not found in storage");
  if (obj.bytes !== input.bytes)
    throw ApiError.badRequest(
      `Size mismatch: storage has ${obj.bytes} bytes, declared ${input.bytes}`,
    );
  try {
    const doc = await AppRelease.create({ ...input, createdBy: who.actor.label });
    await audit(who, "app_release.create", doc, {
      sha256: input.sha256,
      bytes: input.bytes,
      mandatory: input.mandatory,
    });
    return toDTO(doc.toObject() as AppReleaseDoc);
  } catch (err) {
    if (isDuplicateKeyError(err))
      throw ApiError.conflict(`Version code ${input.versionCode} is already registered`);
    throw err;
  }
}

async function load(id: string) {
  if (!Types.ObjectId.isValid(id)) throw ApiError.notFound();
  const r = await AppRelease.findById(id).lean<AppReleaseDoc>();
  if (!r) throw ApiError.notFound();
  return r;
}

export async function updateRelease(
  who: ReleaseActor,
  id: string,
  input: { releaseNotes?: string; mandatory?: boolean; withdrawn?: boolean },
) {
  const before = await load(id);
  const set: Record<string, unknown> = {};
  if (input.releaseNotes !== undefined) set.releaseNotes = input.releaseNotes;
  if (input.mandatory !== undefined) set.mandatory = input.mandatory;
  if (input.withdrawn !== undefined) set.withdrawnAt = input.withdrawn ? new Date() : null;
  await AppRelease.updateOne({ _id: before._id }, { $set: set });
  const after = await load(id);
  await audit(who, input.withdrawn ? "app_release.withdraw" : "app_release.update", after, {
    changes: {
      mandatory: [before.mandatory, after.mandatory],
      withdrawn: [Boolean(before.withdrawnAt), Boolean(after.withdrawnAt)],
    },
  });
  return toDTO(after);
}

/** Signed-in download (CMS page). */
export async function downloadUrl(who: ReleaseActor, id: string): Promise<string> {
  const r = await load(id);
  const { url } = await presignGet(r.storageKey, fileName(r));
  await audit(who, "app_release.download", r);
  return url;
}

// ── Short-lived public links for the QR code (open in Chrome on the TV, no login) ──

function sign(payload: string): string {
  return createHmac("sha256", env().AUTH_SECRET).update(`apk-link:${payload}`).digest("base64url");
}

export async function createPublicLink(who: ReleaseActor, id: string): Promise<DownloadLinkDTO> {
  const r = await load(id);
  if (r.withdrawnAt) throw ApiError.conflict("This release was withdrawn");
  const exp = Date.now() + PUBLIC_LINK_TTL_MS;
  const payload = `${r._id.toHexString()}.${exp}`;
  await audit(who, "app_release.link", r, { expiresAt: new Date(exp) });
  return {
    url: `${env().APP_URL.replace(/\/$/, "")}/api/app/d/${payload}.${sign(payload)}`,
    expiresAt: new Date(exp).toISOString(),
  };
}

/** Validate a public link token and return a presigned storage URL. */
export async function resolvePublicLink(token: string, ip: string): Promise<string> {
  const m = /^([a-f0-9]{24})\.(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) throw ApiError.notFound();
  const [, id, exp, sig] = m;
  if (!safeEqual(sign(`${id}.${exp}`), sig!) || Number(exp) < Date.now()) {
    throw new ApiError(
      410,
      "link_expired",
      "This download link has expired. Open the download page in the CMS again.",
    );
  }
  const r = await load(id!);
  if (r.withdrawnAt) throw new ApiError(410, "release_withdrawn", "This release was withdrawn.");
  const { url } = await presignGet(r.storageKey, fileName(r), 5 * 60);
  await audit({ actor: SYSTEM_ACTOR, ip }, "app_release.download", r, { via: "qr_link" });
  return url;
}

// ── Device self-update ──────────────────────────────────────────────────────

export async function latestForDevice(currentVersionCode: number): Promise<LatestReleaseDTO> {
  const r = await AppRelease.findOne({
    withdrawnAt: null,
    versionCode: { $gt: currentVersionCode },
  })
    .sort({ versionCode: -1 })
    .lean<AppReleaseDoc>();
  if (!r) return { available: false };
  // A mandatory release anywhere between current and latest makes the update mandatory.
  const mandatory = Boolean(
    await AppRelease.exists({
      withdrawnAt: null,
      mandatory: true,
      versionCode: { $gt: currentVersionCode, $lte: r.versionCode },
    }),
  );
  const { url } = await presignGet(r.storageKey, fileName(r), 30 * 60);
  return {
    available: true,
    versionCode: r.versionCode,
    versionName: r.versionName,
    sha256: r.sha256,
    bytes: r.bytes,
    mandatory,
    releaseNotes: r.releaseNotes ?? "",
    url,
  };
}
