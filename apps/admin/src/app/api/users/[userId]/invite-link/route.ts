import { objectId } from "@signage/shared";
import { parseParam } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { issueUserLink } from "@/server/services/users";

export const POST = route<{ userId: string }>({ permission: "user:manage" }, async (ctx) =>
  json(await issueUserLink(ctx, parseParam(ctx.params.userId, objectId), "invite")),
);
