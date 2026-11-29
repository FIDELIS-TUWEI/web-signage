import "server-only";
import { recordAudit, SYSTEM_ACTOR } from "../audit/audit";
import { AuditLog, AuthToken, Media, Revision, Screen, Session, User } from "../db/models";
import { env } from "../env";
import { logger } from "../logger";

/**
 * Data-retention job (Kenya Data Protection Act s.25(e) storage limitation, s.39 retention).
 *
 * TTL indexes already expire sessions, one-time links, rate-limit counters,
 * pairing codes, commands (30 d), heartbeats (14 d) and audit entries. This job covers
 * what a TTL index can't:
 *   - audit entries older than the *current* policy (a TTL is fixed when the entry is written)
 *   - personal data of invites never accepted, and of accounts disabled for a long time
 *   - network identifiers of unpaired screens
 *   - old content revisions (keeps enough history for rollback)
 *   - records of deleted media (the files themselves are removed at delete time)
 *
 * Idempotent and safe to run more than once a day.
 */

const DAY = 24 * 60 * 60 * 1000;

export const RETENTION = {
  /** Invites never accepted: the e-mail address is the only personal data, drop it. */
  unacceptedInviteDays: 30,
  /** Disabled (not erased) accounts are anonymised after this long. */
  disabledUserDays: 365,
  /** IP addresses of unpaired screens. */
  revokedScreenTelemetryDays: 30,
  /** Revisions: always keep the newest N per item; older ones go once past the age limit. */
  revisionsKeep: 20,
  revisionMaxAgeDays: 180,
  deletedMediaDays: 30,
} as const;

export interface RetentionReport {
  auditDeleted: number;
  invitesAnonymised: number;
  disabledUsersAnonymised: number;
  screensScrubbed: number;
  revisionsDeleted: number;
  mediaRecordsDeleted: number;
  durationMs: number;
}

async function anonymiseUsers(filter: Record<string, unknown>): Promise<number> {
  const users = await User.find(filter, { _id: 1 }).lean();
  for (const { _id: uid } of users) {
    await User.updateOne(
      { _id: uid, erasedAt: null },
      {
        $set: {
          name: "Erased user",
          email: `erased-${uid.toHexString()}@invalid.local`,
          passwordHash: null,
          status: "disabled",
          erasedAt: new Date(),
          totp: { enabled: false, secretEnc: null, pendingSecretEnc: null, lastTimeStep: 0 },
        },
      },
    );
    await Session.deleteMany({ userId: uid });
    await AuthToken.deleteMany({ userId: uid });
    await AuditLog.updateMany({ "actor.id": uid }, { $set: { "actor.label": "Erased user" } });
    await AuditLog.updateMany(
      { "entity.type": "user", "entity.id": uid },
      { $set: { "entity.label": "Erased user" } },
    );
  }
  return users.length;
}

async function pruneRevisions(now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - RETENTION.revisionMaxAgeDays * DAY);
  // Only items with more than `revisionsKeep` revisions can have anything to prune.
  const groups = await Revision.aggregate<{ _id: { t: string; id: unknown }; versions: number[] }>([
    { $sort: { version: -1 } },
    {
      $group: {
        _id: { t: "$entityType", id: "$entityId" },
        versions: { $push: "$version" },
        n: { $sum: 1 },
      },
    },
    { $match: { n: { $gt: RETENTION.revisionsKeep } } },
    { $project: { versions: { $slice: ["$versions", RETENTION.revisionsKeep - 1, 1] } } },
  ]);
  let deleted = 0;
  for (const g of groups) {
    const oldestKept = g.versions[0];
    if (oldestKept === undefined) continue;
    const res = await Revision.deleteMany({
      entityType: g._id.t,
      entityId: g._id.id,
      version: { $lt: oldestKept },
      publishedAt: { $lt: cutoff },
    });
    deleted += res.deletedCount;
  }
  return deleted;
}

export async function runRetention(now = new Date()): Promise<RetentionReport> {
  const started = Date.now();
  const ago = (days: number) => new Date(now.getTime() - days * DAY);

  const audit = await AuditLog.deleteMany({ at: { $lt: ago(env().AUDIT_RETENTION_DAYS) } });

  const invitesAnonymised = await anonymiseUsers({
    status: "invited",
    erasedAt: null,
    createdAt: { $lt: ago(RETENTION.unacceptedInviteDays) },
  });
  const disabledUsersAnonymised = await anonymiseUsers({
    status: "disabled",
    erasedAt: null,
    updatedAt: { $lt: ago(RETENTION.disabledUserDays) },
  });

  const screens = await Screen.updateMany(
    {
      status: "revoked",
      revokedAt: { $lt: ago(RETENTION.revokedScreenTelemetryDays) },
      $or: [{ "telemetry.ip": { $ne: null } }, { "telemetry.publicIp": { $ne: null } }],
    },
    { $set: { "telemetry.ip": null, "telemetry.publicIp": null } },
  );

  const revisionsDeleted = await pruneRevisions(now);
  const media = await Media.deleteMany({ deletedAt: { $lt: ago(RETENTION.deletedMediaDays) } });

  const report: RetentionReport = {
    auditDeleted: audit.deletedCount,
    invitesAnonymised,
    disabledUsersAnonymised,
    screensScrubbed: screens.modifiedCount,
    revisionsDeleted,
    mediaRecordsDeleted: media.deletedCount,
    durationMs: Date.now() - started,
  };
  logger.info("retention run", { ...report });
  await recordAudit({
    actor: SYSTEM_ACTOR,
    action: "system.retention",
    entity: { type: "system", label: "Data retention" },
    meta: { ...report, auditRetentionDays: env().AUDIT_RETENTION_DAYS },
  });
  return report;
}
