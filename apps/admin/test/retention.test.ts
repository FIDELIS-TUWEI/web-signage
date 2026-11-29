import { Types } from "mongoose";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as cronRoute from "@/app/api/cron/retention/route";
import { recordAudit, SYSTEM_ACTOR } from "@/server/audit/audit";
import { createSession } from "@/server/auth/sessions";
import { AuditLog, Media, Revision, Screen, Session, User } from "@/server/db/models";
import { resetEnvCache } from "@/server/env";
import { RETENTION, runRetention } from "@/server/retention/retention";
import { call, makeProperty, makeUser, makeZone } from "./helpers";

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (d: number) => new Date(Date.now() - d * DAY);
const SECRET = "cron-secret-for-tests-0123456789";

let pid: string;

beforeEach(async () => {
  pid = (await makeProperty("voco")).id;
});

afterEach(() => {
  delete process.env.CRON_SECRET;
  resetEnvCache();
});

/** Mongoose timestamps are immutable, so back-date through the driver. */
const backdate = (
  model: { collection: { updateOne: (...a: never[]) => unknown } },
  id: string,
  set: Record<string, unknown>,
) =>
  (model.collection.updateOne as (f: unknown, u: unknown) => Promise<unknown>)(
    { _id: new Types.ObjectId(id) },
    { $set: set },
  );

describe("data retention", () => {
  it("drops audit entries older than the current policy, even if their TTL is later", async () => {
    await recordAudit({ actor: SYSTEM_ACTOR, action: "test.old", entity: { type: "test" } });
    await recordAudit({ actor: SYSTEM_ACTOR, action: "test.new", entity: { type: "test" } });
    await AuditLog.collection.updateOne({ action: "test.old" }, { $set: { at: daysAgo(400) } });

    const report = await runRetention();
    expect(report.auditDeleted).toBe(1);
    expect(await AuditLog.exists({ action: "test.old" })).toBeNull();
    expect(await AuditLog.exists({ action: "test.new" })).not.toBeNull();
    // The run itself is audited.
    const entry = await AuditLog.findOne({ action: "system.retention" }).lean();
    expect(entry?.meta).toMatchObject({ auditDeleted: 1, auditRetentionDays: 365 });
  });

  it("anonymises stale invites and long-disabled accounts, and nothing else", async () => {
    const staleInvite = await makeUser("content_editor", [pid], { status: "invited" });
    const freshInvite = await makeUser("content_editor", [pid], { status: "invited" });
    const oldDisabled = await makeUser("viewer", [pid], { status: "disabled" });
    const recentDisabled = await makeUser("viewer", [pid], { status: "disabled" });
    const active = await makeUser("it_manager", [pid]);
    await backdate(User, staleInvite.id, {
      createdAt: daysAgo(RETENTION.unacceptedInviteDays + 1),
    });
    await backdate(User, oldDisabled.id, { updatedAt: daysAgo(RETENTION.disabledUserDays + 1) });
    await backdate(User, active.id, { createdAt: daysAgo(900), updatedAt: daysAgo(900) });
    await createSession(oldDisabled.id, { ip: "127.0.0.1" });
    expect(await Session.countDocuments({ userId: oldDisabled.id })).toBe(1);
    await recordAudit({
      actor: { type: "user", id: oldDisabled.id, label: oldDisabled.name },
      action: "event.publish",
      entity: { type: "event" },
    });

    const report = await runRetention();
    expect(report.invitesAnonymised).toBe(1);
    expect(report.disabledUsersAnonymised).toBe(1);

    const byId = async (id: string) => User.findById(id).lean();
    for (const id of [staleInvite.id, oldDisabled.id]) {
      const u = await byId(id);
      expect(u?.erasedAt).toBeInstanceOf(Date);
      expect(u?.name).toBe("Erased user");
      expect(u?.email).toMatch(/^erased-.*@invalid\.local$/);
    }
    for (const u of [freshInvite, recentDisabled, active]) {
      expect((await byId(u.id))?.email).toBe(u.email);
    }
    expect(await Session.countDocuments({ userId: oldDisabled.id })).toBe(0);
    const audited = await AuditLog.findOne({ action: "event.publish" }).lean();
    expect(audited?.actor.label).toBe("Erased user");
  });

  it("scrubs IP addresses of long-unpaired screens", async () => {
    const zoneId = await makeZone(pid);
    const mk = (status: "active" | "revoked", revokedDaysAgo: number | null) =>
      Screen.create({
        propertyId: pid,
        zoneId,
        name: `s-${status}-${revokedDaysAgo}`,
        status,
        revokedAt: revokedDaysAgo === null ? null : daysAgo(revokedDaysAgo),
        telemetry: { ip: "192.168.1.20", publicIp: "41.90.1.2", model: "HiDPT" },
      });
    const old = await mk("revoked", RETENTION.revokedScreenTelemetryDays + 1);
    const recent = await mk("revoked", 2);
    const live = await mk("active", null);

    expect((await runRetention()).screensScrubbed).toBe(1);
    const o = await Screen.findById(old._id).lean();
    expect(o?.telemetry).toMatchObject({ ip: null, publicIp: null, model: "HiDPT" });
    expect((await Screen.findById(recent._id).lean())?.telemetry?.ip).toBe("192.168.1.20");
    expect((await Screen.findById(live._id).lean())?.telemetry?.publicIp).toBe("41.90.1.2");
  });

  it("keeps the newest revisions per item and only prunes old ones", async () => {
    const entityId = new Types.ObjectId();
    const publishedBy = new Types.ObjectId();
    const total = RETENTION.revisionsKeep + 5;
    await Revision.insertMany(
      Array.from({ length: total }, (_, i) => ({
        propertyId: pid,
        entityType: "promotion",
        entityId,
        version: i + 1,
        snapshot: { title: `v${i + 1}` },
        publishedBy,
        // v1..v3 are old; the rest recent.
        publishedAt: i < 3 ? daysAgo(RETENTION.revisionMaxAgeDays + 10) : daysAgo(1),
      })),
    );
    // A second item with few revisions is never touched, however old.
    await Revision.create({
      propertyId: pid,
      entityType: "event",
      entityId: new Types.ObjectId(),
      version: 1,
      snapshot: {},
      publishedBy,
      publishedAt: daysAgo(1000),
    });

    expect((await runRetention()).revisionsDeleted).toBe(3);
    const versions = (await Revision.find({ entityId }).sort({ version: 1 }).lean()).map(
      (r) => r.version,
    );
    expect(versions[0]).toBe(4);
    expect(versions).toHaveLength(total - 3);
    expect(await Revision.countDocuments({ entityType: "event" })).toBe(1);
  });

  it("removes records of media deleted more than 30 days ago", async () => {
    const base = {
      propertyId: pid,
      kind: "image",
      provider: "cloudinary",
      mimeType: "image/jpeg",
      bytes: 1000,
      originalName: "a.jpg",
      url: "https://res.cloudinary.com/x/a.jpg",
    };
    const mk = (n: string, deletedAt: Date | null) =>
      Media.collection.insertOne({ ...base, providerId: n, deletedAt, createdAt: new Date() });
    await mk("old", daysAgo(RETENTION.deletedMediaDays + 1));
    await mk("recent", daysAgo(3));
    await mk("live", null);
    expect((await runRetention()).mediaRecordsDeleted).toBe(1);
    expect(await Media.collection.countDocuments()).toBe(2);
  });
});

describe("GET /api/cron/retention", () => {
  it("is disabled without CRON_SECRET", async () => {
    resetEnvCache();
    const res = await call(cronRoute.GET, "/api/cron/retention");
    expect(res.status).toBe(404);
  });

  it("requires the bearer secret, then runs the job", async () => {
    process.env.CRON_SECRET = SECRET;
    resetEnvCache();
    expect((await call(cronRoute.GET, "/api/cron/retention")).status).toBe(401);
    expect(
      (
        await call(cronRoute.GET, "/api/cron/retention", {
          headers: { authorization: "Bearer wrong-secret-wrong-secret-xx" },
        })
      ).status,
    ).toBe(401);
    const ok = await call(cronRoute.GET, "/api/cron/retention", {
      headers: { authorization: `Bearer ${SECRET}` },
    });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ ok: true, result: { auditDeleted: 0 } });
  });
});
