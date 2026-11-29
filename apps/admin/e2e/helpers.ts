import { type APIRequestContext, type Browser, expect, type Page } from "@playwright/test";

export const USERS = {
  itManager: "it.manager@demo.local",
  editor: "editor.voco@demo.local",
  editorArgyle: "editor.argyle@demo.local",
} as const;
const PASSWORD = "e2e demo password";

/** Sign in through the real form (Auth.js credentials + server-side session). */
export async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => u.pathname === "/");
}

export async function signedInContext(browser: Browser, email: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await login(page, email);
  return { context, page };
}

interface Property {
  id: string;
  slug: string;
}

/** Pair a "screen" exactly as the player does, claimed by a signed-in IT manager. */
export async function pairScreen(it: APIRequestContext, device: APIRequestContext, slug: string) {
  const { items } = (await (await it.get("/api/properties")).json()) as { items: Property[] };
  const property = items.find((p) => p.slug === slug);
  expect(property, `property ${slug}`).toBeTruthy();
  const zones = (await (await it.get(`/api/properties/${property!.id}/zones`)).json()) as {
    items: { id: string }[];
  };
  const start = (await (
    await device.post("/api/player/pair", { data: { device: { model: "E2E screen" } } })
  ).json()) as { code: string; pollSecret: string };
  const claim = await it.post(`/api/properties/${property!.id}/screens/pair`, {
    data: { code: start.code, name: "E2E lobby screen", zoneId: zones.items[0]!.id },
  });
  expect(claim.status()).toBe(201);
  const status = (await (await device.post("/api/player/pair/status", { data: start })).json()) as {
    status: string;
    deviceToken: string;
  };
  expect(status.status).toBe("paired");
  return { propertyId: property!.id, token: status.deviceToken };
}

export interface ManifestLike {
  contentVersion: number;
  promotions: Record<string, { title: string }>;
}

export async function fetchManifest(device: APIRequestContext, token: string) {
  const res = await device.get("/api/player/manifest", {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(res.status()).toBe(200);
  return (await res.json()) as ManifestLike;
}

export const promoTitles = (m: ManifestLike) => Object.values(m.promotions).map((p) => p.title);
