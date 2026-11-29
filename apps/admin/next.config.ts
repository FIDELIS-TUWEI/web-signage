import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

/** Browser → bucket uploads (manual APK upload): AWS S3 / Lightsail, R2, or a custom endpoint. */
const storageOrigins = [
  "https://*.amazonaws.com",
  "https://*.r2.cloudflarestorage.com",
  ...(process.env.S3_ENDPOINT ? [new URL(process.env.S3_ENDPOINT).origin] : []),
].join(" ");

/**
 * Baseline CSP. 'unsafe-inline' for scripts is required by Next's inline
 * bootstrap unless nonces are used; Phase 7 hardening moves to nonce-based CSP.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com",
  "media-src 'self' blob: https://res.cloudinary.com",
  "font-src 'self' data:",
  `connect-src 'self' https://*.ably.io wss://*.ably.io https://*.ably.net wss://*.ably.net https://*.ably-realtime.com wss://*.ably-realtime.com https://api.cloudinary.com ${storageOrigins}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  // "standalone" for the Docker image on AWS Lightsail; Vercel uses its own output.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  poweredByHeader: false,
  reactStrictMode: true,
  transpilePackages: ["@pulse/shared", "@pulse/ui-tokens", "@pulse/player-ui", "react-native-web"],
  // The CMS live preview renders the player's own React Native templates via react-native-web.
  turbopack: {
    resolveAlias: { "react-native": "react-native-web" },
    resolveExtensions: [
      ".web.tsx",
      ".web.ts",
      ".web.js",
      ".tsx",
      ".ts",
      ".jsx",
      ".js",
      ".mjs",
      ".json",
    ],
  },
  serverExternalPackages: [
    "mongoose",
    "bcryptjs",
    "ably",
    "@aws-sdk/client-s3",
    "@aws-sdk/s3-request-presigner",
  ],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
