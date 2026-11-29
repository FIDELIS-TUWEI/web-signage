import "server-only";
import type { PublishableDTO, PublishStatus, RevisionDTO } from "@pulse/shared";
import { type Model, Types } from "mongoose";
import { normalize } from "../audit/diff";
import { Revision, User } from "../db/models";
import { ApiError } from "../http/errors";
import type { AuthedContext } from "../http/route";
import { contentChanged } from "./notify";

export type Ctx = AuthedContext<Record<string, string>>;
export type RevisionEntity = "event" | "promotion" | "forex_board" | "playlist";

/** Shape every draft/publish document shares (see models/content.ts `publishFields`). */
export interface PubDoc {
  _id: Types.ObjectId;
  propertyId: Types.ObjectId;
  status: PublishStatus;
  version: number;
  hasUnpublishedChanges: boolean;
  publishedAt: Date | null;
  publishedBy: Types.ObjectId | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  updatedAt: Date;
  draft: unknown;
  published: unknown;
}

export interface PublishableConfig<TDraft> {
  entityType: RevisionEntity;
  model: Model<PubDoc>;
  label(draft: TDraft): string;
  /** Cross-document checks (references belong to this property, etc.). Throws ApiError. */
  validate(ctx: Ctx, draft: TDraft): Promise<void>;
  /** Dotted path searched by `?q=` */
  searchField: string;
  sort: Record<string, 1 | -1>;
}

/** Plain JSON copy (ObjectIds → hex, Dates → ISO) of a draft/published subdocument. */
export function plain<T>(value: unknown): T {
  return normalize(value ?? null, false) as T;
}

export function toPublishableDTO<T>(doc: PubDoc): PublishableDTO<T> {
  return {
    id: doc._id.toHexString(),
    propertyId: doc.propertyId.toHexString(),
    status: doc.status,
    version: doc.version,
    hasUnpublishedChanges: doc.hasUnpublishedChanges,
    publishedAt: doc.publishedAt?.toISOString() ?? null,
    publishedBy: doc.publishedBy?.toHexString() ?? null,
    updatedAt: doc.updatedAt.toISOString(),
    draft: plain<T>(doc.draft),
    published: doc.published ? plain<T>(doc.published) : null,
  };
}

export function publishable<TDraft>(cfg: PublishableConfig<TDraft>) {
  const { model, entityType } = cfg;
  const conflict = () =>
    ApiError.conflict("Someone else changed this at the same time. Reload and try again.");

  async function load(ctx: Ctx, id: string) {
    if (!Types.ObjectId.isValid(id)) throw ApiError.notFound();
    const doc = await model
      .findOne({ _id: new Types.ObjectId(id), propertyId: new Types.ObjectId(ctx.propertyId) })
      .lean<PubDoc>();
    if (!doc) throw ApiError.notFound();
    return doc;
  }

  const entity = (doc: PubDoc, draft: unknown) => ({
    type: entityType,
    id: doc._id,
    label: cfg.label(plain<TDraft>(draft)),
  });

  /** Atomic update guarded by the version we read — rejects concurrent publishes. */
  async function guardedUpdate(doc: PubDoc, set: Record<string, unknown>) {
    const res = await model.updateOne(
      { _id: doc._id, version: doc.version, updatedAt: doc.updatedAt },
      { $set: { ...set, updatedAt: new Date() } },
    );
    if (res.matchedCount === 0) throw conflict();
    return (await model.findById(doc._id).lean<PubDoc>())!;
  }

  async function writeRevision(
    ctx: Ctx,
    doc: PubDoc,
    snapshot: unknown,
    extra: { kind: "publish" | "rollback"; rolledBackFrom?: number },
  ) {
    await Revision.create({
      propertyId: doc.propertyId,
      entityType,
      entityId: doc._id,
      version: doc.version,
      snapshot: plain(snapshot),
      publishedBy: new Types.ObjectId(ctx.user.id),
      publishedAt: doc.publishedAt ?? new Date(),
      kind: extra.kind,
      rolledBackFrom: extra.rolledBackFrom ?? null,
    });
  }

  return {
    load,

    async list(ctx: Ctx, q: { status?: PublishStatus | undefined; q?: string | undefined }) {
      const filter: Record<string, unknown> = { propertyId: new Types.ObjectId(ctx.propertyId) };
      filter.status = q.status ?? { $ne: "archived" };
      if (q.q)
        filter[cfg.searchField] = new RegExp(q.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const docs = await model.find(filter).sort(cfg.sort).limit(500).lean<PubDoc[]>();
      return docs.map((d) => toPublishableDTO<TDraft>(d));
    },

    async get(ctx: Ctx, id: string) {
      return toPublishableDTO<TDraft>(await load(ctx, id));
    },

    async create(ctx: Ctx, draft: TDraft) {
      await cfg.validate(ctx, draft);
      const created = await model.create({
        propertyId: new Types.ObjectId(ctx.propertyId),
        status: "draft",
        version: 0,
        hasUnpublishedChanges: true,
        draft,
        published: null,
        createdBy: new Types.ObjectId(ctx.user.id),
        updatedBy: new Types.ObjectId(ctx.user.id),
      });
      const doc = created.toObject() as PubDoc;
      await ctx.audit({
        action: `${entityType}.create`,
        entity: entity(doc, doc.draft),
        after: doc.draft,
      });
      return toPublishableDTO<TDraft>(doc);
    },

    async updateDraft(ctx: Ctx, id: string, draft: TDraft) {
      const doc = await load(ctx, id);
      if (doc.status === "archived") throw ApiError.conflict("Archived items can't be edited");
      await cfg.validate(ctx, draft);
      const next = await guardedUpdate(doc, {
        draft,
        hasUnpublishedChanges: true,
        updatedBy: new Types.ObjectId(ctx.user.id),
      });
      await ctx.audit({
        action: `${entityType}.update`,
        entity: entity(next, next.draft),
        before: doc.draft,
        after: next.draft,
      });
      return toPublishableDTO<TDraft>(next);
    },

    async publish(ctx: Ctx, id: string) {
      const doc = await load(ctx, id);
      if (doc.status === "archived") throw ApiError.conflict("Archived items can't be published");
      // Re-check references: media or venues may have been removed since the draft was saved.
      await cfg.validate(ctx, plain<TDraft>(doc.draft));
      const now = new Date();
      const next = await guardedUpdate(doc, {
        published: doc.draft,
        status: "published",
        version: doc.version + 1,
        publishedAt: now,
        publishedBy: new Types.ObjectId(ctx.user.id),
        hasUnpublishedChanges: false,
        updatedBy: new Types.ObjectId(ctx.user.id),
      });
      await writeRevision(ctx, next, next.published, { kind: "publish" });
      const contentVersion = await contentChanged(doc.propertyId, {
        entityType,
        entityId: doc._id,
        action: "publish",
      });
      await ctx.audit({
        action: `${entityType}.publish`,
        entity: entity(next, next.published),
        before: doc.published ?? null,
        after: next.published,
        meta: { version: next.version, contentVersion },
      });
      return toPublishableDTO<TDraft>(next);
    },

    async unpublish(ctx: Ctx, id: string) {
      const doc = await load(ctx, id);
      if (!doc.published) throw ApiError.conflict("This isn't live");
      const next = await guardedUpdate(doc, {
        published: null,
        status: "draft",
        hasUnpublishedChanges: true,
        updatedBy: new Types.ObjectId(ctx.user.id),
      });
      const contentVersion = await contentChanged(doc.propertyId, {
        entityType,
        entityId: doc._id,
        action: "unpublish",
      });
      await ctx.audit({
        action: `${entityType}.unpublish`,
        entity: entity(doc, doc.published),
        before: doc.published,
        meta: { contentVersion },
      });
      return toPublishableDTO<TDraft>(next);
    },

    /** Throw away unpublished edits — draft goes back to what's live. */
    async discard(ctx: Ctx, id: string) {
      const doc = await load(ctx, id);
      if (!doc.published) throw ApiError.conflict("Nothing is live to go back to");
      const next = await guardedUpdate(doc, {
        draft: doc.published,
        hasUnpublishedChanges: false,
        updatedBy: new Types.ObjectId(ctx.user.id),
      });
      await ctx.audit({
        action: `${entityType}.discard`,
        entity: entity(next, next.draft),
        before: doc.draft,
        after: next.draft,
      });
      return toPublishableDTO<TDraft>(next);
    },

    async archive(ctx: Ctx, id: string) {
      const doc = await load(ctx, id);
      if (doc.status === "archived") return toPublishableDTO<TDraft>(doc);
      const wasLive = Boolean(doc.published);
      const next = await guardedUpdate(doc, {
        published: null,
        status: "archived",
        updatedBy: new Types.ObjectId(ctx.user.id),
      });
      if (wasLive)
        await contentChanged(doc.propertyId, { entityType, entityId: doc._id, action: "archive" });
      await ctx.audit({
        action: `${entityType}.archive`,
        entity: entity(doc, doc.draft),
        meta: { wasLive },
      });
      return toPublishableDTO<TDraft>(next);
    },

    /** One-click rollback: re-publish an earlier version (default: the one before the current). */
    async rollback(ctx: Ctx, id: string, version?: number) {
      const doc = await load(ctx, id);
      if (doc.status === "archived") throw ApiError.conflict("Archived items can't be rolled back");
      const target = await Revision.findOne(
        version
          ? { entityType, entityId: doc._id, version }
          : {
              entityType,
              entityId: doc._id,
              version: { $lt: doc.version },
              kind: { $in: ["publish", "rollback"] },
            },
      )
        .sort({ version: -1 })
        .lean();
      if (!target)
        throw ApiError.conflict(
          version ? "That version doesn't exist" : "There is no earlier version to roll back to",
        );
      const snapshot = target.snapshot as TDraft;
      await cfg.validate(ctx, snapshot);
      const now = new Date();
      const next = await guardedUpdate(doc, {
        published: snapshot,
        draft: snapshot,
        status: "published",
        version: doc.version + 1,
        publishedAt: now,
        publishedBy: new Types.ObjectId(ctx.user.id),
        hasUnpublishedChanges: false,
        updatedBy: new Types.ObjectId(ctx.user.id),
      });
      await writeRevision(ctx, next, snapshot, {
        kind: "rollback",
        rolledBackFrom: target.version,
      });
      const contentVersion = await contentChanged(doc.propertyId, {
        entityType,
        entityId: doc._id,
        action: "rollback",
      });
      await ctx.audit({
        action: `${entityType}.rollback`,
        entity: entity(next, snapshot),
        before: doc.published ?? null,
        after: snapshot,
        meta: { toVersion: target.version, newVersion: next.version, contentVersion },
      });
      return toPublishableDTO<TDraft>(next);
    },

    async revisions(ctx: Ctx, id: string): Promise<RevisionDTO[]> {
      const doc = await load(ctx, id);
      const revs = await Revision.find({ entityType, entityId: doc._id })
        .sort({ version: -1 })
        .limit(50)
        .lean();
      const names = new Map(
        (
          await User.find(
            {
              _id: {
                $in: [...new Set(revs.map((r) => r.publishedBy.toHexString()))].map(
                  (x) => new Types.ObjectId(x),
                ),
              },
            },
            { name: 1 },
          ).lean()
        ).map((u) => [u._id.toHexString(), u.name]),
      );
      return revs.map((r) => ({
        version: r.version,
        publishedAt: r.publishedAt.toISOString(),
        publishedBy: r.publishedBy.toHexString(),
        publishedByName: names.get(r.publishedBy.toHexString()) ?? null,
        kind: (r.kind ?? "publish") as RevisionDTO["kind"],
        rolledBackFrom: r.rolledBackFrom ?? null,
      }));
    },
  };
}

export type PublishableService<T> = ReturnType<typeof publishable<T>>;
