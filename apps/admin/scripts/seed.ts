/**
 * Idempotent seed: indexes, both properties, zones, venues, the first super
 * admin and (outside production) one demo user per role.
 *
 *   pnpm seed            # reads apps/admin/.env.local
 *
 * Content samples (events, promos, forex, playlists) are added in Phase 2.
 */
import type { Role, ZoneKind } from "@signage/shared";
import type mongoose from "mongoose";
import { hashPassword } from "@/server/auth/password";
import { connectDb, disconnectDb } from "@/server/db/connect";
import * as models from "@/server/db/models";
import { Property, User, Venue, Zone } from "@/server/db/models";

const PROPERTIES = [
  {
    slug: "voco-nairobi-airport",
    name: "voco Nairobi Airport Suites",
    themeKey: "voco" as const,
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

  console.warn("Seed complete.");
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => void disconnectDb());
