import "server-only";
import {
  contentListQuery,
  eventDraftSchema,
  objectId,
  playlistDraftSchema,
  promotionDraftSchema,
  type PublishableKind,
  rollbackSchema,
} from "@pulse/shared";
import type { z } from "zod";
import { ApiError } from "../http/errors";
import { parseJson, parseParam, parseQuery } from "../http/request";
import { json, route } from "../http/route";
import { assertPermission } from "../rbac/scope";
import { SERVICES } from "./services";

type PP = { propertyId: string };
type IP = PP & { id: string };
type AP = IP & { action: string };

const SCHEMAS: Record<PublishableKind, z.ZodType> = {
  events: eventDraftSchema,
  promotions: promotionDraftSchema,
  playlists: playlistDraftSchema,
};

/**
 * Standard REST surface for a draft/publish content type:
 *   GET/POST   /api/properties/:propertyId/<kind>
 *   GET/PATCH/DELETE /api/properties/:propertyId/<kind>/:id      (DELETE = archive)
 *   GET  …/:id/revisions
 *   POST …/:id/{publish|unpublish|discard|rollback}
 * Permissions: read = content:read, edit = content:write, go-live actions = content:publish.
 */
export function contentRoutes(kind: PublishableKind) {
  const svc = SERVICES[kind];
  const schema = SCHEMAS[kind];
  const scoped = { propertyParam: "propertyId" as const };

  return {
    collection: {
      GET: route<PP>({ permission: "content:read", ...scoped }, async (ctx) =>
        json({ items: await svc.list(ctx, parseQuery(ctx.req, contentListQuery)) }),
      ),
      POST: route<PP>({ permission: "content:write", ...scoped }, async (ctx) =>
        json(await svc.create(ctx, (await parseJson(ctx.req, schema)) as never), { status: 201 }),
      ),
    },
    item: {
      GET: route<IP>({ permission: "content:read", ...scoped }, async (ctx) =>
        json(await svc.get(ctx, parseParam(ctx.params.id, objectId))),
      ),
      PATCH: route<IP>({ permission: "content:write", ...scoped }, async (ctx) =>
        json(
          await svc.updateDraft(
            ctx,
            parseParam(ctx.params.id, objectId),
            (await parseJson(ctx.req, schema)) as never,
          ),
        ),
      ),
      DELETE: route<IP>({ permission: "content:write", ...scoped }, async (ctx) =>
        json(await svc.archive(ctx, parseParam(ctx.params.id, objectId))),
      ),
    },
    action: {
      GET: route<AP>({ permission: "content:read", ...scoped }, async (ctx) => {
        if (ctx.params.action !== "revisions") throw ApiError.notFound();
        return json({ items: await svc.revisions(ctx, parseParam(ctx.params.id, objectId)) });
      }),
      POST: route<AP>({ permission: "content:read", ...scoped }, async (ctx) => {
        const id = parseParam(ctx.params.id, objectId);
        switch (ctx.params.action) {
          case "publish":
            assertPermission(ctx.user, "content:publish");
            return json(await svc.publish(ctx, id));
          case "unpublish":
            assertPermission(ctx.user, "content:publish");
            return json(await svc.unpublish(ctx, id));
          case "rollback": {
            assertPermission(ctx.user, "content:publish");
            const { version } = await parseJson(ctx.req, rollbackSchema);
            return json(await svc.rollback(ctx, id, version));
          }
          case "discard":
            assertPermission(ctx.user, "content:write");
            return json(await svc.discard(ctx, id));
          default:
            throw ApiError.notFound();
        }
      }),
    },
  };
}
