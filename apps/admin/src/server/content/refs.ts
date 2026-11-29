import "server-only";
import { Types } from "mongoose";
import { Media, Promotion, Screen, Venue, Zone } from "../db/models";
import { ApiError } from "../http/errors";

type Ids = (string | null | undefined)[];

export interface RefSet {
  /** Any media (image or video). */
  media?: Ids;
  images?: Ids;
  venues?: Ids;
  promotions?: Ids;
  zones?: Ids;
  screens?: Ids;
}

const clean = (ids: Ids | undefined) => [
  ...new Set((ids ?? []).filter((v): v is string => Boolean(v))),
];

/**
 * Verify every referenced document exists, is live and belongs to the same
 * property — prevents linking another property's media/screens by id.
 */
export async function assertRefs(propertyId: string, refs: RefSet): Promise<void> {
  const pid = new Types.ObjectId(propertyId);
  const checks: [string, Ids | undefined, (ids: Types.ObjectId[]) => Promise<number>][] = [
    [
      "Media",
      refs.media,
      (ids) => Media.countDocuments({ _id: { $in: ids }, propertyId: pid, deletedAt: null }),
    ],
    [
      "Image",
      refs.images,
      (ids) =>
        Media.countDocuments({
          _id: { $in: ids },
          propertyId: pid,
          deletedAt: null,
          kind: "image",
        }),
    ],
    ["Venue", refs.venues, (ids) => Venue.countDocuments({ _id: { $in: ids }, propertyId: pid })],
    [
      "Promotion",
      refs.promotions,
      (ids) =>
        Promotion.countDocuments({
          _id: { $in: ids },
          propertyId: pid,
          status: { $ne: "archived" },
        }),
    ],
    ["Zone", refs.zones, (ids) => Zone.countDocuments({ _id: { $in: ids }, propertyId: pid })],
    [
      "Screen",
      refs.screens,
      (ids) => Screen.countDocuments({ _id: { $in: ids }, propertyId: pid, status: "active" }),
    ],
  ];
  for (const [label, raw, count] of checks) {
    const ids = clean(raw);
    if (!ids.length) continue;
    if (ids.some((id) => !Types.ObjectId.isValid(id)))
      throw ApiError.badRequest(`${label} not found`);
    const found = await count(ids.map((id) => new Types.ObjectId(id)));
    if (found !== ids.length) {
      throw ApiError.badRequest(
        `${label} not found in this property (it may have been deleted or archived)`,
      );
    }
  }
}
