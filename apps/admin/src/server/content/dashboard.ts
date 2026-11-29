import "server-only";
import type { DashboardDTO } from "@pulse/shared";
import { Types } from "mongoose";
import { ForexBoard, Playlist, Promotion, Property, Screen, SignageEvent } from "../db/models";
import { isForexStale } from "./forex";
import type { Ctx } from "./publishing";

/** A screen counts as online if it sent a heartbeat in the last 2 minutes (heartbeats every 60s). */
const ONLINE_WINDOW_MS = 2 * 60_000;
const EXPIRY_HORIZON_MS = 3 * 86_400_000;

export async function getDashboard(ctx: Ctx): Promise<DashboardDTO> {
  const pid = new Types.ObjectId(ctx.propertyId);
  const now = new Date();
  const horizon = new Date(now.getTime() + EXPIRY_HORIZON_MS);
  const live = { propertyId: pid, status: "published" };

  const [
    eventsLive,
    promotionsLive,
    playlistsLive,
    unpublished,
    endingEvents,
    endingPromos,
    board,
    property,
    screensTotal,
    screensOnline,
  ] = await Promise.all([
    SignageEvent.countDocuments({ ...live, "published.endAt": { $gte: now } }),
    Promotion.countDocuments({
      ...live,
      $or: [{ "published.validTo": null }, { "published.validTo": { $gte: now } }],
    }),
    Playlist.countDocuments(live),
    Promise.all(
      [SignageEvent, Promotion, Playlist].map((m) =>
        (m as typeof Playlist).countDocuments({
          propertyId: pid,
          status: { $ne: "archived" },
          hasUnpublishedChanges: true,
        }),
      ),
    ).then((c) => c.reduce((a, b) => a + b, 0)),
    SignageEvent.find(
      { ...live, "published.endAt": { $gte: now, $lte: horizon } },
      { published: 1 },
    )
      .sort({ "published.endAt": 1 })
      .limit(10)
      .lean(),
    Promotion.find({ ...live, "published.validTo": { $gte: now, $lte: horizon } }, { published: 1 })
      .sort({ "published.validTo": 1 })
      .limit(10)
      .lean(),
    ForexBoard.findOne({ propertyId: pid }, { published: 1, publishedAt: 1 }).lean(),
    Property.findById(pid, { "settings.forexStaleHours": 1 }).lean(),
    Screen.countDocuments({ propertyId: pid, status: "active" }),
    Screen.countDocuments({
      propertyId: pid,
      status: "active",
      lastSeenAt: { $gte: new Date(now.getTime() - ONLINE_WINDOW_MS) },
    }),
  ]);

  const staleAfterHours = property?.settings?.forexStaleHours ?? 24;
  const expiringSoon: DashboardDTO["expiringSoon"] = [
    ...endingEvents.map((e) => ({
      type: "event" as const,
      id: e._id.toHexString(),
      title: e.published!.title,
      endsAt: e.published!.endAt.toISOString(),
    })),
    ...endingPromos.map((p) => ({
      type: "promotion" as const,
      id: p._id.toHexString(),
      title: p.published!.title,
      endsAt: p.published!.validTo!.toISOString(),
    })),
  ].sort((a, b) => a.endsAt.localeCompare(b.endsAt));

  return {
    counts: { eventsLive, promotionsLive, playlistsLive, unpublishedChanges: unpublished },
    expiringSoon,
    forex: {
      lastPublishedAt: board?.publishedAt?.toISOString() ?? null,
      isStale: board?.published ? isForexStale(board.publishedAt ?? null, staleAfterHours) : true,
      rateCount: board?.published?.rates?.length ?? 0,
      staleAfterHours,
    },
    screens: { total: screensTotal, online: screensOnline },
  };
}
