import { NextResponse } from "next/server";
import { screenSynced } from "@/server/content/notify";
import { Screen } from "@/server/db/models";
import { getScreenManifest } from "@/server/player/manifest-builder";
import { deviceRoute } from "@/server/player/device-route";

/**
 * The screen's fully resolved content. Supports If-None-Match so an unchanged
 * manifest costs a 304 with no body.
 */
export const GET = deviceRoute(async ({ req, screen }) => {
  const { manifest, etag } = await getScreenManifest(screen);
  if (screen.manifestEtag !== etag || screen.contentVersion !== manifest.contentVersion) {
    await Screen.updateOne(
      { _id: screen._id },
      { $set: { manifestEtag: etag, contentVersion: manifest.contentVersion } },
      { timestamps: false },
    );
    if (screen.contentVersion !== manifest.contentVersion)
      await screenSynced(screen, manifest.contentVersion);
  }
  if (req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers: { etag } });
  }
  return NextResponse.json(manifest, { headers: { etag } });
});
