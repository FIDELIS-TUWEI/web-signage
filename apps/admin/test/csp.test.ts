import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { buildCsp, createNonce } from "@/lib/csp";
import { proxy } from "@/proxy";

const req = (path: string, cookies: Record<string, string> = {}) =>
  new NextRequest(new URL(path, "http://localhost:3000"), {
    headers: {
      cookie: Object.entries(cookies)
        .map(([k, v]) => `${k}=${v}`)
        .join("; "),
    },
  });

describe("content security policy", () => {
  it("allows only nonce-tagged scripts in production", () => {
    const csp = buildCsp({ nonce: "abc123", isDev: false });
    const script = csp.split("; ").find((d) => d.startsWith("script-src"));
    expect(script).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("adds the storage endpoint and Sentry ingest origins to connect-src only", () => {
    const csp = buildCsp({
      nonce: "n",
      isDev: false,
      storageEndpoint: "https://acct.r2.cloudflarestorage.com/bucket",
      sentryDsn: "https://key@o123.ingest.de.sentry.io/456",
    });
    const connect = csp.split("; ").find((d) => d.startsWith("connect-src"))!;
    expect(connect).toContain("https://acct.r2.cloudflarestorage.com");
    expect(connect).toContain("https://o123.ingest.de.sentry.io");
    expect(connect).not.toContain("key@");
    expect(buildCsp({ nonce: "n", isDev: false, sentryDsn: "not a url" })).not.toContain(
      "not a url",
    );
  });

  it("generates a fresh 128-bit nonce", () => {
    const a = createNonce();
    expect(Buffer.from(a, "base64")).toHaveLength(16);
    expect(createNonce()).not.toBe(a);
  });
});

describe("proxy", () => {
  it("sets a per-request nonce CSP on pages and forwards the nonce to rendering", () => {
    const res = proxy(req("/events", { "authjs.session-token": "x" }));
    const csp = res.headers.get("content-security-policy")!;
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    // Request headers overridden for the render are echoed by NextResponse.next().
    expect(res.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    const other = proxy(req("/events", { "authjs.session-token": "x" }));
    expect(other.headers.get("content-security-policy")).not.toBe(csp);
  });

  it("redirects signed-out visitors to the login page, keeping the destination", () => {
    const res = proxy(req("/screens?pair=123456"));
    expect(res.status).toBe(307);
    const to = new URL(res.headers.get("location")!);
    expect(to.pathname).toBe("/login");
    expect(to.searchParams.get("callbackUrl")).toBe("/screens?pair=123456");
  });

  it("leaves public pages open and gives APIs a no-render policy", () => {
    for (const p of ["/login", "/privacy", "/invite/abc", "/reset-password"]) {
      expect(proxy(req(p)).status, p).toBe(200);
    }
    expect(proxy(req("/privacy-not-really")).status).toBe(307);
    const api = proxy(req("/api/health"));
    expect(api.headers.get("content-security-policy")).toBe(
      "default-src 'none'; frame-ancestors 'none'",
    );
  });
});
