#!/usr/bin/env node
/**
 * CI: publish a sideload APK built by EAS to the CMS.
 *   node scripts/ci/publish-release.mjs <eas-build.json>
 *
 * Env: CMS_URL, RELEASE_UPLOAD_TOKEN, RELEASE_NOTES (optional), MANDATORY ("true"/"false")
 *
 * Steps: download artifact → SHA-256 + size → presigned upload URL → PUT to
 * the private bucket → register (the CMS verifies the object exists and its size).
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const [, , buildJsonPath] = process.argv;
const { CMS_URL, RELEASE_UPLOAD_TOKEN, RELEASE_NOTES = "", MANDATORY = "false" } = process.env;

function fail(msg) {
  console.error(`::error::${msg}`);
  process.exit(1);
}
if (!buildJsonPath) fail("usage: publish-release.mjs <eas-build.json>");
if (!CMS_URL || !RELEASE_UPLOAD_TOKEN) fail("CMS_URL and RELEASE_UPLOAD_TOKEN are required");

const builds = JSON.parse(await readFile(buildJsonPath, "utf8"));
const build = Array.isArray(builds) ? builds[0] : builds;
const artifactUrl = build?.artifacts?.applicationArchiveUrl ?? build?.artifacts?.buildUrl;
const versionName = build?.appVersion;
const versionCode = Number(build?.appBuildVersion);
if (build?.status !== "FINISHED" || !artifactUrl)
  fail(`EAS build not finished or no artifact (status ${build?.status})`);
if (!/^\d+\.\d+\.\d+/.test(versionName ?? "") || !Number.isInteger(versionCode))
  fail(`Unexpected version ${versionName} (${build?.appBuildVersion})`);

const api = async (path, body) => {
  const res = await fetch(new URL(path, CMS_URL), {
    method: "POST",
    headers: {
      authorization: `Bearer ${RELEASE_UPLOAD_TOKEN}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) fail(`${path} → ${res.status} ${text}`);
  return JSON.parse(text);
};

console.log(`Downloading ${versionName} (${versionCode}) from EAS…`);
const dl = await fetch(artifactUrl);
if (!dl.ok) fail(`artifact download failed: ${dl.status}`);
const apk = Buffer.from(await dl.arrayBuffer());
const sha256 = createHash("sha256").update(apk).digest("hex");
console.log(`  ${apk.length} bytes, sha256 ${sha256}`);

const up = await api("/api/app/releases/upload-url", { versionCode, versionName });
const put = await fetch(up.uploadUrl, { method: "PUT", headers: up.headers, body: apk });
if (!put.ok) fail(`upload to storage failed: ${put.status} ${await put.text()}`);

const release = await api("/api/app/releases", {
  versionCode,
  versionName,
  storageKey: up.storageKey,
  sha256,
  bytes: apk.length,
  releaseNotes: RELEASE_NOTES.slice(0, 4000),
  mandatory: MANDATORY === "true",
});
console.log(
  `Published release ${release.versionName} (${release.versionCode}) — screens will pick it up within 6 hours.`,
);
