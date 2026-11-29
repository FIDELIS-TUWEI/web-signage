import "server-only";
import type {
  ClaimScreenInput,
  DeviceInfo,
  PairStartDTO,
  PairStatusDTO,
  ScreenDTO,
} from "@pulse/shared";
import { randomInt } from "node:crypto";
import { Types } from "mongoose";
import { recordAudit } from "../audit/audit";
import { decryptSecret, encryptSecret, randomToken, sha256 } from "../crypto";
import { PairingCode, Screen, Zone } from "../db/models";
import { env } from "../env";
import { ApiError, isDuplicateKeyError } from "../http/errors";
import type { AuthedContext } from "../http/route";
import { toScreenDTO } from "./screens";

const CODE_TTL_MS = 15 * 60_000;

/** Step 1 (screen, unauthenticated): get a 6-digit code and a secret to poll with. */
export async function startPairing(device: DeviceInfo): Promise<PairStartDTO> {
  const pollSecret = randomToken(32);
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    try {
      await PairingCode.create({
        code,
        pollSecretHash: sha256(pollSecret),
        deviceInfo: device,
        expiresAt,
      });
      const pairUrl = `${env().APP_URL.replace(/\/$/, "")}/screens?pair=${code}`;
      return { code, pollSecret, expiresAt: expiresAt.toISOString(), pairUrl };
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err;
    }
  }
  throw new ApiError(503, "pairing_busy", "Couldn't allocate a pairing code. Try again.");
}

/**
 * Step 3 (screen): poll until an admin claims the code. The device token is
 * returned exactly once and then wiped from the pairing record.
 */
export async function pairingStatus(code: string, pollSecret: string): Promise<PairStatusDTO> {
  const doc = await PairingCode.findOne({ code }).select("+pendingTokenEnc").lean();
  if (!doc || doc.pollSecretHash !== sha256(pollSecret)) return { status: "expired" };
  if (doc.claimedScreenId) {
    const taken = await PairingCode.findOneAndUpdate(
      { _id: doc._id, pendingTokenEnc: { $type: "string" } },
      { $set: { pendingTokenEnc: null, expiresAt: new Date() } },
    )
      .select("+pendingTokenEnc")
      .lean();
    if (!taken?.pendingTokenEnc) return { status: "expired" };
    return {
      status: "paired",
      screenId: doc.claimedScreenId.toHexString(),
      deviceToken: decryptSecret(taken.pendingTokenEnc),
    };
  }
  if (doc.expiresAt.getTime() <= Date.now()) return { status: "expired" };
  return { status: "pending", expiresAt: doc.expiresAt.toISOString() };
}

/** Step 2 (admin): claim the code shown on a screen and register it in a zone. */
export async function claimScreen(
  ctx: AuthedContext<Record<string, string>>,
  input: Required<ClaimScreenInput>,
): Promise<ScreenDTO> {
  const pid = new Types.ObjectId(ctx.propertyId);
  const zone = await Zone.findOne({
    _id: new Types.ObjectId(input.zoneId),
    propertyId: pid,
  }).lean();
  if (!zone) throw ApiError.badRequest("Choose a zone in this property");

  const pairing = await PairingCode.findOne({
    code: input.code,
    claimedScreenId: null,
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!pairing)
    throw ApiError.badRequest(
      "That code is wrong or has expired. Check the screen — codes refresh every 15 minutes.",
    );

  const token = randomToken(32);
  const screen = await Screen.create({
    propertyId: pid,
    zoneId: zone._id,
    name: input.name,
    orientation: input.orientation,
    deviceTokenHash: sha256(token),
    tokenIssuedAt: new Date(),
    status: "active",
    pairedBy: new Types.ObjectId(ctx.user.id),
    pairedAt: new Date(),
    telemetry: pairing.deviceInfo ?? {},
  });
  const claimed = await PairingCode.updateOne(
    { _id: pairing._id, claimedScreenId: null },
    {
      $set: {
        claimedScreenId: screen._id,
        pendingTokenEnc: encryptSecret(token),
        expiresAt: new Date(Date.now() + CODE_TTL_MS),
      },
    },
  );
  if (claimed.modifiedCount === 0) {
    // Someone else claimed it a moment earlier.
    await Screen.deleteOne({ _id: screen._id });
    throw ApiError.conflict("This code was just used to pair another screen");
  }
  const dto = toScreenDTO(screen.toObject(), zone.name, 0);
  await ctx.audit({
    action: "screen.pair",
    entity: { type: "screen", id: screen._id, label: screen.name },
    after: {
      name: dto.name,
      zone: zone.name,
      orientation: dto.orientation,
      model: dto.telemetry.model ?? null,
    },
  });
  return dto;
}

/** Audit helper for device-originated events. */
export function deviceAudit(
  screen: { _id: Types.ObjectId; name: string; propertyId: Types.ObjectId },
  action: string,
  meta?: Record<string, unknown>,
) {
  return recordAudit({
    actor: { type: "device", id: screen._id.toHexString(), label: screen.name },
    action,
    entity: { type: "screen", id: screen._id, label: screen.name },
    propertyId: screen.propertyId,
    meta,
  });
}
