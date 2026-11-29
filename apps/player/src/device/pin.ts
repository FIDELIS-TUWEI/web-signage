/**
 * Offline maintenance-PIN check against the salted hash shipped in the
 * manifest ("v1$salt$sha256hex(salt:pin)"). The hasher is injected so this
 * stays pure (expo-crypto on device, node:crypto in tests).
 */
export type Sha256Hex = (input: string) => Promise<string>;

export async function verifyPin(
  pin: string,
  stored: string | null,
  sha256: Sha256Hex,
): Promise<boolean> {
  if (!stored || !/^\d{4,8}$/.test(pin)) return false;
  const [version, salt, expected] = stored.split("$");
  if (version !== "v1" || !salt || !expected) return false;
  const actual = await sha256(`${salt}:${pin}`);
  // Constant-time-ish comparison (length is fixed for hex SHA-256).
  let diff = actual.length ^ expected.length;
  for (let i = 0; i < Math.min(actual.length, expected.length); i++)
    diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/** After this many wrong PINs the keypad locks for LOCKOUT_MS. */
export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCKOUT_MS = 5 * 60_000;
