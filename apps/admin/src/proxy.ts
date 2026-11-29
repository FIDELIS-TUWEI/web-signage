import { type NextRequest, NextResponse } from "next/server";
import { API_CSP, buildCsp, createNonce } from "@/lib/csp";

/**
 * Runs before every page and API request:
 *  1. Sets a per-request nonce-based Content-Security-Policy. Next reads the
 *     nonce from the request's CSP header and tags its own scripts with it.
 *  2. Redirect guard for CMS pages: only checks that an Auth.js session cookie
 *     is present. The real check (session in MongoDB, role, property scope)
 *     happens in server components and every API route.
 */
const PUBLIC_PREFIXES = ["/login", "/invite", "/reset-password", "/privacy"];
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (pathname.startsWith("/api")) {
    const res = NextResponse.next();
    res.headers.set("Content-Security-Policy", API_CSP);
    return res;
  }

  const nonce = createNonce();
  const csp = buildCsp({
    nonce,
    isDev: process.env.NODE_ENV !== "production",
    storageEndpoint: process.env.S3_ENDPOINT,
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  });

  const isPublic = PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!isPublic && !SESSION_COOKIES.some((c) => req.cookies.has(c))) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("callbackUrl", pathname + search);
    return NextResponse.redirect(url);
  }

  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

export const config = {
  matcher: [
    {
      source:
        "/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:png|jpg|svg|ico|webp)$).*)",
      // Prefetches are served from the router cache with the original page's nonce.
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
