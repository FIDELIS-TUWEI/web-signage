import "server-only";
import type { ForexBoardDTO, ForexDraft } from "@pulse/shared";
import { type Model, Types } from "mongoose";
import { ForexBoard, Property } from "../db/models";
import { ApiError } from "../http/errors";
import { type Ctx, type PubDoc, publishable, toPublishableDTO } from "./publishing";

const engine = publishable<ForexDraft>({
  entityType: "forex_board",
  model: ForexBoard as unknown as Model<PubDoc>,
  label: (d) => `Forex board (${d.rates.length} currencies)`,
  searchField: "draft.note",
  sort: { updatedAt: -1 },
  validate: async () => undefined,
});

export function isForexStale(
  publishedAt: Date | string | null,
  staleAfterHours: number,
  now = Date.now(),
): boolean {
  if (!publishedAt) return true;
  return now - new Date(publishedAt).getTime() > staleAfterHours * 3_600_000;
}

/** One board per property, created on first access. */
async function ensureBoard(ctx: Ctx): Promise<PubDoc> {
  const pid = new Types.ObjectId(ctx.propertyId);
  const uid = new Types.ObjectId(ctx.user.id);
  const doc = await ForexBoard.findOneAndUpdate(
    { propertyId: pid },
    {
      $setOnInsert: {
        propertyId: pid,
        status: "draft",
        version: 0,
        hasUnpublishedChanges: false,
        draft: { rates: [], note: null },
        published: null,
        createdBy: uid,
        updatedBy: uid,
      },
    },
    { upsert: true, returnDocument: "after" },
  ).lean<PubDoc>();
  return doc!;
}

async function toDTO(ctx: Ctx, doc: PubDoc): Promise<ForexBoardDTO> {
  const prop = await Property.findById(ctx.propertyId, { "settings.forexStaleHours": 1 }).lean();
  const staleAfterHours = prop?.settings?.forexStaleHours ?? 24;
  return {
    ...toPublishableDTO<ForexDraft>(doc),
    staleAfterHours,
    isStale: isForexStale(doc.publishedAt, staleAfterHours),
  };
}

export async function getForexBoard(ctx: Ctx) {
  return toDTO(ctx, await ensureBoard(ctx));
}

export async function saveForexBoard(ctx: Ctx, draft: ForexDraft, publish: boolean) {
  const board = await ensureBoard(ctx);
  const id = board._id.toHexString();
  await engine.updateDraft(ctx, id, draft);
  if (publish) {
    if (!draft.rates.length)
      throw ApiError.badRequest("Add at least one currency before publishing");
    await engine.publish(ctx, id);
  }
  return toDTO(ctx, await engine.load(ctx, id));
}

type Action = "publish" | "unpublish" | "discard" | "rollback";
export async function forexAction(ctx: Ctx, action: Action, version?: number) {
  const id = (await ensureBoard(ctx))._id.toHexString();
  if (action === "rollback") await engine.rollback(ctx, id, version);
  else await engine[action](ctx, id);
  return toDTO(ctx, await engine.load(ctx, id));
}

export async function forexRevisions(ctx: Ctx) {
  return engine.revisions(ctx, (await ensureBoard(ctx))._id.toHexString());
}
