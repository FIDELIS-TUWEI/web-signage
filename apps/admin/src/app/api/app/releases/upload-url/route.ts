import { releaseUploadUrlSchema } from "@pulse/shared";
import { NextResponse } from "next/server";
import { parseJson } from "@/server/http/request";
import { createUploadUrl } from "@/server/releases/releases";
import { ciOrUserRoute } from "@/server/releases/release-route";

/** Presigned PUT URL into the private APK bucket (15 min). */
export const POST = ciOrUserRoute("release:manage", async (req) =>
  NextResponse.json(await createUploadUrl(await parseJson(req, releaseUploadUrlSchema))),
);
