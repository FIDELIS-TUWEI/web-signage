import { registerReleaseSchema } from "@pulse/shared";
import { NextResponse } from "next/server";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { listReleases, registerRelease } from "@/server/releases/releases";
import { ciOrUserRoute } from "@/server/releases/release-route";

export const GET = route({ permission: "release:read" }, async () =>
  json({ items: await listReleases() }),
);

/** Register an uploaded APK (CI or IT Manager). */
export const POST = ciOrUserRoute("release:manage", async (req, who) =>
  NextResponse.json(await registerRelease(who, await parseJson(req, registerReleaseSchema)), {
    status: 201,
  }),
);
