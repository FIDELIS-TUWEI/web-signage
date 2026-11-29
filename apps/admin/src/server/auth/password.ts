import "server-only";
import bcrypt from "bcryptjs";

const COST = 12;

/** Hash compared against when a user doesn't exist, so response time doesn't reveal valid emails. */
let dummyHash: Promise<string> | undefined;
function getDummyHash() {
  return (dummyHash ??= bcrypt.hash("signage-timing-equaliser", COST));
}

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, COST);
}

export async function verifyPassword(
  plain: string,
  hash: string | null | undefined,
): Promise<boolean> {
  if (!hash) {
    await bcrypt.compare(plain, await getDummyHash());
    return false;
  }
  return bcrypt.compare(plain, hash);
}
