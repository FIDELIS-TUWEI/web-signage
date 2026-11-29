import { signUploadSchema } from "@pulse/shared";
import { parseJson } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { createUploadSignature } from "@/server/media/media-service";
import { enforceRateLimit } from "@/server/rate-limit";

/** Short-lived signed upload parameters, pinned to this property's folder and allowed formats. */
export const POST = route<{ propertyId: string }>(
  { permission: "media:write", propertyParam: "propertyId" },
  async (ctx) => {
    await enforceRateLimit({ name: "media:sign", limit: 120, windowSec: 3600 }, ctx.user.id);
    const { kind } = await parseJson(ctx.req, signUploadSchema);
    return json(createUploadSignature(ctx, kind));
  },
);
