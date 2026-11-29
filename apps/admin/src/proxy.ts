import { type NextRequest, NextResponse } from "next/server";

/**
 * Lightweight redirect guard for CMS pages. It only checks that an Auth.js
 * session cookie is present; the real check (session in MongoDB, role,
 * property scope) happens in server components and every API route.
 */
const PUBLIC_PREFIXES = ["/login", "/invite", "/reset-password", "/api", "/_next", "/favicon"];
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const hasSession = SESSION_COOKIES.some((c) => req.cookies.has(c));
  if (!hasSession) {
    const url = new URL("/login", req.url);
    if (pathname !== "/") url.searchParams.set("callbackUrl", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|svg|ico|webp)$).*)"],
};
