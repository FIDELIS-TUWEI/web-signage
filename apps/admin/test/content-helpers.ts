import { Media, Venue } from "@/server/db/models";

export async function makeVenue(propertyId: string, name = "Kilimanjaro Room") {
  const v = await Venue.create({ propertyId, name });
  return v._id.toHexString();
}

export async function makeMedia(
  propertyId: string,
  kind: "image" | "video" = "image",
  uploadedBy = "000000000000000000000001",
) {
  const m = await Media.create({
    propertyId,
    kind,
    title: `${kind} asset`,
    provider: "cloudinary",
    providerId: `pulse/${propertyId}/${kind}-${Math.random().toString(36).slice(2)}`,
    providerVersion: 1,
    url: `https://res.cloudinary.com/demo/${kind}/upload/v1/x`,
    mime: kind === "image" ? "image/jpeg" : "video/mp4",
    bytes: 1000,
    uploadedBy,
  });
  return m._id.toHexString();
}

export const eventDraft = (over: Record<string, unknown> = {}) => ({
  title: "Safaricom Leadership Summit",
  description: "Annual leadership forum",
  startAt: "2026-12-10T06:00:00.000Z",
  endAt: "2026-12-10T14:00:00.000Z",
  hostName: "Safaricom PLC",
  ...over,
});

export const promoDraft = (over: Record<string, unknown> = {}) => ({
  title: "Happy hour 2-for-1",
  details: "All cocktails, 5–7pm",
  outlet: "bar",
  validFrom: "2026-12-01T00:00:00.000Z",
  validTo: "2026-12-31T21:00:00.000Z",
  ...over,
});
