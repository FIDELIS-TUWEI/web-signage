import { inviteUserSchema, userListQuery } from "@signage/shared";
import { parseJson, parseQuery } from "@/server/http/request";
import { json, route } from "@/server/http/route";
import { inviteUser, listUsers } from "@/server/services/users";

export const GET = route({ permission: "user:read" }, async (ctx) =>
  json({ items: await listUsers(ctx.user, parseQuery(ctx.req, userListQuery)) }),
);

/** Invite a user. Returns a one-time link to share (no email delivery yet). */
export const POST = route({ permission: "user:manage" }, async (ctx) =>
  json(await inviteUser(ctx, await parseJson(ctx.req, inviteUserSchema)), { status: 201 }),
);
