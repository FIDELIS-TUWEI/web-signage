import "server-only";
import { RateLimit } from "./db/models";
import { ApiError } from "./http/errors";

export interface RateLimitRule {
  /** Logical bucket name, e.g. "login:ip". */
  name: string;
  limit: number;
  windowSec: number;
}

export const RATE_LIMITS = {
  loginByIp: { name: "login:ip", limit: 20, windowSec: 15 * 60 },
  oneTimeLinkByIp: { name: "otl:ip", limit: 10, windowSec: 15 * 60 },
  totpByUser: { name: "totp:user", limit: 10, windowSec: 15 * 60 },
  accountByUser: { name: "account:user", limit: 10, windowSec: 15 * 60 },
  pairingByIp: { name: "pair:ip", limit: 30, windowSec: 15 * 60 },
  /** Screens poll every few seconds while showing their code; several may share one IP (NAT). */
  pairingPollByIp: { name: "pairpoll:ip", limit: 3000, windowSec: 15 * 60 },
} satisfies Record<string, RateLimitRule>;

/**
 * Fixed-window counter stored in MongoDB so limits hold across serverless
 * instances and process restarts. Throws 429 when exceeded.
 */
export async function enforceRateLimit(rule: RateLimitRule, subject: string): Promise<void> {
  const now = Date.now();
  const windowMs = rule.windowSec * 1000;
  const bucket = Math.floor(now / windowMs);
  const id = `${rule.name}:${subject}:${bucket}`;
  const expiresAt = new Date((bucket + 1) * windowMs);

  const doc = await RateLimit.findOneAndUpdate(
    { _id: id },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
    { upsert: true, returnDocument: "after", lean: true },
  );
  if ((doc?.count ?? 0) > rule.limit) {
    throw ApiError.tooManyRequests(Math.ceil((expiresAt.getTime() - now) / 1000));
  }
}
