/**
 * Content-Security-Policy, built per request in `proxy.ts` with a fresh nonce.
 *
 * Scripts: only Next's own nonce-tagged scripts and what they load
 * ('strict-dynamic'). No 'unsafe-inline' for scripts in production.
 * Styles keep 'unsafe-inline': react-native-web (live preview) and Radix
 * set inline styles at runtime, and style injection is not a script-execution vector.
 */

export interface CspOptions {
  nonce: string;
  isDev: boolean;
  /** Extra origins the browser uploads to (manual APK upload to the bucket). */
  storageEndpoint?: string | undefined;
  /** Sentry DSN; its ingest origin is allowed for error reports. */
  sentryDsn?: string | undefined;
}

const ABLY = [
  "https://*.ably.io",
  "wss://*.ably.io",
  "https://*.ably.net",
  "wss://*.ably.net",
  "https://*.ably-realtime.com",
  "wss://*.ably-realtime.com",
];

function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function buildCsp({ nonce, isDev, storageEndpoint, sentryDsn }: CspOptions): string {
  const connect = [
    "'self'",
    ...ABLY,
    "https://api.cloudinary.com",
    "https://*.amazonaws.com",
    "https://*.r2.cloudflarestorage.com",
    originOf(storageEndpoint),
    originOf(sentryDsn),
  ].filter(Boolean);

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://res.cloudinary.com",
    "media-src 'self' blob: https://res.cloudinary.com",
    "font-src 'self' data:",
    `connect-src ${connect.join(" ")}${isDev ? " ws:" : ""}`,
    "worker-src 'self' blob:",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

/** JSON API responses never render anything. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

/** 128-bit random nonce, base64 (Web Crypto: works in the Node and Edge runtimes). */
export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
