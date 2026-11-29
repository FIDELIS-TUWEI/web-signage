import "server-only";
import type { EventDraft, PlaylistDraft, PromotionDraft, PublishableKind } from "@pulse/shared";
import type { Model } from "mongoose";
import { Playlist, Promotion, SignageEvent } from "../db/models";
import { ApiError } from "../http/errors";
import { type PubDoc, publishable, type PublishableService } from "./publishing";
import { assertRefs } from "./refs";

const asPub = (m: unknown) => m as Model<PubDoc>;

export const eventsService = publishable<EventDraft>({
  entityType: "event",
  model: asPub(SignageEvent),
  label: (d) => d.title,
  searchField: "draft.title",
  sort: { "draft.startAt": -1 },
  validate: (ctx, d) =>
    assertRefs(ctx.propertyId, {
      venues: [d.venueId],
      images: [d.hostLogoMediaId, d.imageMediaId],
    }),
});

export const promotionsService = publishable<PromotionDraft>({
  entityType: "promotion",
  model: asPub(Promotion),
  label: (d) => d.title,
  searchField: "draft.title",
  sort: { updatedAt: -1 },
  validate: (ctx, d) => assertRefs(ctx.propertyId, { media: [d.mediaId] }),
});

export const playlistsService = publishable<PlaylistDraft>({
  entityType: "playlist",
  model: asPub(Playlist),
  label: (d) => d.name,
  searchField: "draft.name",
  sort: { "draft.name": 1 },
  async validate(ctx, d) {
    const media: string[] = [];
    const images: (string | null)[] = [];
    const promotions: string[] = [];
    const venues: (string | null)[] = [];
    for (const s of d.slides) {
      if (s.template === "media") media.push(s.mediaId);
      else if (s.template === "promo") promotions.push(s.promotionId);
      else if (s.template === "welcome") images.push(s.options.backgroundMediaId);
      else if (s.template === "events_board") venues.push(s.options.venueId);
    }
    const zones: string[] = [];
    const screens: string[] = [];
    for (const a of d.assignments) {
      if (a.targetType === "property" && a.targetId !== ctx.propertyId) {
        throw ApiError.badRequest("A playlist can only be assigned within its own property");
      }
      if (a.targetType === "zone") zones.push(a.targetId);
      if (a.targetType === "screen") screens.push(a.targetId);
    }
    await assertRefs(ctx.propertyId, { media, images, promotions, venues, zones, screens });
  },
});

export const SERVICES: Record<PublishableKind, PublishableService<never>> = {
  events: eventsService as unknown as PublishableService<never>,
  promotions: promotionsService as unknown as PublishableService<never>,
  playlists: playlistsService as unknown as PublishableService<never>,
};
