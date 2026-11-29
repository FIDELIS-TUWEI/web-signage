import "server-only";
import { PRODUCT } from "@pulse/shared";
import { generateSecret, generateURI, verify } from "otplib";
import QRCode from "qrcode";
import { decryptSecret, encryptSecret } from "../crypto";
import { User } from "../db/models";
import { ApiError } from "../http/errors";

const ISSUER = PRODUCT.name;
/** Accept one 30s step of clock drift either side. */
const TOLERANCE_SEC = 30;

export async function checkTotp(
  secretEnc: string,
  code: string,
  lastTimeStep: number,
): Promise<{ valid: false } | { valid: true; timeStep: number }> {
  const secret = decryptSecret(secretEnc);
  const res = await verify({
    secret,
    token: code,
    epochTolerance: TOLERANCE_SEC,
    afterTimeStep: lastTimeStep || undefined,
  });
  return res.valid
    ? { valid: true, timeStep: (res as { timeStep: number }).timeStep }
    : { valid: false };
}

/** Step 1: generate a pending secret and return an otpauth QR for the authenticator app. */
export async function beginTotpSetup(userId: string, email: string) {
  const user = await User.findById(userId).select("+totp");
  if (!user) throw ApiError.notFound();
  if (user.totp?.enabled) throw ApiError.conflict("Two-factor authentication is already enabled");
  const secret = generateSecret();
  user.set("totp.pendingSecretEnc", encryptSecret(secret));
  await user.save();
  const uri = generateURI({ issuer: ISSUER, label: email, secret });
  return {
    otpauthUri: uri,
    qrDataUrl: await QRCode.toDataURL(uri, { margin: 1, width: 240 }),
    secret,
  };
}

/** Step 2: user proves the app is set up by entering a code. */
export async function confirmTotpSetup(userId: string, code: string): Promise<void> {
  const user = await User.findById(userId).select("+totp");
  const pending = user?.totp?.pendingSecretEnc;
  if (!user || !pending) throw ApiError.badRequest("Start two-factor setup first");
  const res = await checkTotp(pending, code, 0);
  if (!res.valid)
    throw ApiError.badRequest(
      "That code didn't match. Check the time on your phone and try again.",
    );
  user.set("totp", {
    enabled: true,
    secretEnc: pending,
    pendingSecretEnc: null,
    lastTimeStep: res.timeStep,
  });
  await user.save();
}

export async function disableTotp(userId: string): Promise<void> {
  await User.updateOne(
    { _id: userId },
    {
      $set: { totp: { enabled: false, secretEnc: null, pendingSecretEnc: null, lastTimeStep: 0 } },
    },
  );
}
