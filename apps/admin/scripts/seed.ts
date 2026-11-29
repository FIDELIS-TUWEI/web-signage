/**
 * Idempotent seed: indexes, both properties, zones, venues, the first super
 * admin and (outside production) one demo user per role.
 *
 *   pnpm seed            # reads apps/admin/.env.local
 *
 * Sample content (events, promotions, forex, a playlist) is added only to
 * properties that have no content yet, so re-running never duplicates it.
 */
import type { Role, ZoneKind } from "@pulse/shared";
import type mongoose from "mongoose";
import { hashPassword } from "@/server/auth/password";
import { connectDb, disconnectDb } from "@/server/db/connect";
import * as models from "@/server/db/models";
import {
  ForexBoard,
  Playlist,
  Promotion,
  Property,
  Revision,
  SignageEvent,
  User,
  Venue,
  Zone,
} from "@/server/db/models";

const PROPERTIES = [
  {
    slug: "voco-nairobi-airport",
    name: "voco Nairobi Airport Suites",
    themeKey: "voco" as const,
    // Approximate (airport area): confirm in CMS → Settings → Weather.
    weatherLocation: { lat: -1.3192, lon: 36.9278, label: "Nairobi" },
    zones: [
      ["Lobby", "lobby"],
      ["Reception", "reception"],
      ["Restaurant", "restaurant"],
      ["Conference", "conference"],
      ["Bar", "bar"],
    ] as [string, ZoneKind][],
    venues: [
      ["Kilimanjaro Room", "1"],
      ["Mara Boardroom", "1"],
    ],
  },
  {
    slug: "argyle-grand",
    name: "Argyle Grand Hotel",
    themeKey: "argyle" as const,
    weatherLocation: { lat: -1.32, lon: 36.89, label: "Nairobi" },
    zones: [
      ["Lobby", "lobby"],
      ["Reception", "reception"],
      ["Restaurant", "restaurant"],
      ["Conference", "conference"],
      ["Spa", "spa"],
    ] as [string, ZoneKind][],
    venues: [
      ["Grand Ballroom", "G"],
      ["Tsavo Room", "2"],
    ],
  },
];

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is required for seeding`);
  return v;
}

async function upsertUser(
  email: string,
  name: string,
  role: Role,
  propertyIds: mongoose.Types.ObjectId[],
  password: string,
) {
  const existing = await User.findOne({ email });
  if (existing) {
    console.warn(`  · user ${email} exists — left unchanged`);
    return;
  }
  await User.create({
    email,
    name,
    role,
    propertyIds,
    status: "active",
    passwordHash: await hashPassword(password),
    passwordChangedAt: new Date(),
  });
  console.warn(`  + user ${email} (${role})`);
}

const DAY = 86_400_000;
/** Today at HH:mm Nairobi time (UTC+3), shifted by `days`. */
function nairobi(days: number, hh: number, mm = 0): Date {
  const now = new Date(Date.now() + 3 * 3_600_000);
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days, hh - 3, mm),
  );
}

/** Insert a document already published at version 1, with its revision. */
async function insertPublished(
  model: mongoose.Model<never>,
  entityType: string,
  propertyId: mongoose.Types.ObjectId,
  by: mongoose.Types.ObjectId,
  draft: Record<string, unknown>,
) {
  const now = new Date();
  const doc = await (model as unknown as mongoose.Model<Record<string, unknown>>).create({
    propertyId,
    status: "published",
    version: 1,
    hasUnpublishedChanges: false,
    publishedAt: now,
    publishedBy: by,
    createdBy: by,
    updatedBy: by,
    draft,
    published: draft,
  });
  await Revision.create({
    propertyId,
    entityType,
    entityId: doc._id,
    version: 1,
    snapshot: draft,
    publishedBy: by,
    publishedAt: now,
  });
  return doc._id as mongoose.Types.ObjectId;
}

async function seedContent(
  propertyId: mongoose.Types.ObjectId,
  by: mongoose.Types.ObjectId,
  name: string,
) {
  if (await SignageEvent.exists({ propertyId })) {
    console.warn(`  · content exists for ${name} — skipped`);
    return;
  }
  const venues = await Venue.find({ propertyId }).lean();
  const v = (i: number) => venues[i % Math.max(venues.length, 1)]?._id ?? null;
  const E = SignageEvent as unknown as mongoose.Model<never>;
  await insertPublished(E, "event", propertyId, by, {
    title: "Regional Sales Kick-off",
    description: "Welcome delegates — registration from 8:00",
    venueId: v(0),
    startAt: nairobi(0, 9),
    endAt: nairobi(0, 17),
    hostName: "Acme East Africa",
  });
  await insertPublished(E, "event", propertyId, by, {
    title: "Board Meeting",
    description: "",
    venueId: v(1),
    startAt: nairobi(1, 10),
    endAt: nairobi(1, 13),
    hostName: "Private",
  });
  await insertPublished(E, "event", propertyId, by, {
    title: "Wedding Reception",
    description: "Congratulations to the happy couple",
    venueId: v(0),
    startAt: nairobi(6, 18),
    endAt: nairobi(6, 23, 30),
    hostName: null,
  });

  const P = Promotion as unknown as mongoose.Model<never>;
  const happyHour = await insertPublished(P, "promotion", propertyId, by, {
    title: "Happy Hour — 2 for 1 cocktails",
    details: "Every day 17:00–19:00 at the bar",
    outlet: "bar",
    priceText: "2 for 1",
    validFrom: nairobi(-1, 0),
    validTo: new Date(nairobi(0, 0).getTime() + 30 * DAY),
    terms: "Selected cocktails only. Not valid with other offers.",
  });
  const spa = await insertPublished(P, "promotion", propertyId, by, {
    title: "20% off spa treatments",
    details: "Book at reception or call ext. 200",
    outlet: "spa",
    priceText: "20% off",
    validFrom: null,
    validTo: new Date(nairobi(0, 0).getTime() + 14 * DAY),
    terms: null,
  });

  await insertPublished(
    ForexBoard as unknown as mongoose.Model<never>,
    "forex_board",
    propertyId,
    by,
    {
      rates: [
        { code: "USD", buy: 127.5, sell: 131.0 },
        { code: "EUR", buy: 137.0, sell: 142.5 },
        { code: "GBP", buy: 160.0, sell: 166.5 },
        { code: "AED", buy: 34.2, sell: 36.1 },
      ],
      note: "Indicative rates for in-house guests",
    },
  );

  await insertPublished(Playlist as unknown as mongoose.Model<never>, "playlist", propertyId, by, {
    name: "Lobby loop",
    slides: [
      {
        key: "welcome01",
        template: "welcome",
        durationSec: 10,
        transition: "fade",
        options: {
          heading: `Welcome to ${name}`,
          subheading: "We're glad you're here",
          backgroundMediaId: null,
        },
      },
      {
        key: "events001",
        template: "events_board",
        durationSec: 15,
        transition: "fade",
        options: { title: "Today's events", range: "today", venueId: null },
      },
      {
        key: "promo0001",
        template: "promo",
        promotionId: happyHour,
        durationSec: 10,
        transition: "slide",
        options: {},
        window: { days: [], startTime: "12:00", endTime: "19:00" },
      },
      {
        key: "promo0002",
        template: "promo",
        promotionId: spa,
        durationSec: 10,
        transition: "slide",
        options: {},
      },
      {
        key: "forex0001",
        template: "forex_board",
        durationSec: 15,
        transition: "fade",
        options: { title: "Exchange rates (KES)" },
      },
      {
        key: "clock0001",
        template: "clock",
        durationSec: 8,
        transition: "fade",
        options: { showWeather: true },
      },
    ],
    assignments: [{ targetType: "property", targetId: propertyId, priority: 1 }],
  });
  await Property.updateOne({ _id: propertyId }, { $inc: { contentVersion: 1 } });
  console.warn(`  + sample content for ${name}`);
}

async function main() {
  await connectDb();
  console.warn("Syncing indexes…");
  for (const m of Object.values(models)) {
    if (typeof m === "function" && "syncIndexes" in m)
      await (m as typeof mongoose.Model).syncIndexes();
  }

  const ids: Record<string, mongoose.Types.ObjectId> = {};
  for (const p of PROPERTIES) {
    const doc = await Property.findOneAndUpdate(
      { slug: p.slug },
      {
        $setOnInsert: {
          slug: p.slug,
          name: p.name,
          themeKey: p.themeKey,
          timezone: "Africa/Nairobi",
          weatherLocation: p.weatherLocation,
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    ids[p.slug] = doc._id;
    console.warn(`Property ${p.name}`);
    for (const [name, kind] of p.zones) {
      await Zone.updateOne(
        { propertyId: doc._id, slug: slugify(name) },
        { $setOnInsert: { name, kind } },
        { upsert: true },
      );
    }
    for (const [name, floor] of p.venues) {
      await Venue.updateOne(
        { propertyId: doc._id, name },
        { $setOnInsert: { floor } },
        { upsert: true },
      );
    }
  }

  const saEmail = required("SEED_SUPER_ADMIN_EMAIL").toLowerCase();
  const saPassword = required("SEED_SUPER_ADMIN_PASSWORD");
  if (saPassword.length < 12)
    throw new Error("SEED_SUPER_ADMIN_PASSWORD must be at least 12 characters");
  await upsertUser(saEmail, "Super Admin", "super_admin", [], saPassword);

  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (process.env.NODE_ENV !== "production" && demoPassword) {
    const voco = ids["voco-nairobi-airport"]!;
    const argyle = ids["argyle-grand"]!;
    await upsertUser(
      "it.manager@demo.local",
      "Demo IT Manager",
      "it_manager",
      [voco, argyle],
      demoPassword,
    );
    await upsertUser(
      "editor.voco@demo.local",
      "Demo Editor (voco)",
      "content_editor",
      [voco],
      demoPassword,
    );
    await upsertUser(
      "editor.argyle@demo.local",
      "Demo Editor (Argyle)",
      "content_editor",
      [argyle],
      demoPassword,
    );
    await upsertUser("viewer@demo.local", "Demo Viewer", "viewer", [voco], demoPassword);
  }

  const sa = await User.findOne({ email: saEmail }).lean();
  if (sa && process.env.SEED_SAMPLE_CONTENT !== "false") {
    console.warn("Sample content…");
    for (const p of PROPERTIES) await seedContent(ids[p.slug]!, sa._id, p.name);
  }

  console.warn("Seed complete.");
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => void disconnectDb());
