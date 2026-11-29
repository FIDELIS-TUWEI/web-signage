import { objectId, updateUserSchema } from "@signage/shared";
import { parseJson, parseParam } from "@/server/http/request";
import { json, noContent, route } from "@/server/http/route";
import { eraseUser, getUser, updateUser } from "@/server/services/users";

type P = { userId: string };

export const GET = route<P>({ permission: "user:read" }, async (ctx) =>
  json(await getUser(ctx.user, parseParam(ctx.params.userId, objectId))),
);

export const PATCH = route<P>({ permission: "user:manage" }, async (ctx) =>
  json(
    await updateUser(
      ctx,
      parseParam(ctx.params.userId, objectId),
      await parseJson(ctx.req, updateUserSchema),
    ),
  ),
);

/** Erase personal data (Kenya DPA right to erasure). The record stays for audit integrity. */
export const DELETE = route<P>({ permission: "user:manage" }, async (ctx) => {
  await eraseUser(ctx, parseParam(ctx.params.userId, objectId));
  return noContent();
});
