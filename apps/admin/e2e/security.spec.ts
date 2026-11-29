import { expect, test } from "@playwright/test";
import { login, USERS } from "./helpers";

test("pages get a per-request nonce CSP and run without violations", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy/i.test(m.text()))
      violations.push(m.text());
  });
  const res = await page.goto("/login");
  const csp = res?.headers()["content-security-policy"] ?? "";
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
  expect(nonce).toBeTruthy();
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(res?.headers()["x-frame-options"]).toBe("DENY");

  const second = await page.request.get("/login");
  expect(second.headers()["content-security-policy"]).not.toContain(nonce!);

  // The app hydrates and works under the policy (signing in needs client JS).
  await login(page, USERS.itManager);
  await page.getByRole("link", { name: "Live preview" }).click();
  await expect(page.getByText(/Slide \d+ of \d+/).first()).toBeVisible();
  expect(violations).toEqual([]);
});

test("the privacy notice is public", async ({ page }) => {
  const res = await page.goto("/privacy");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Privacy notice" })).toBeVisible();
  await expect(page.getByText("Audit log", { exact: true })).toBeVisible();
});

test("signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/screens");
  await expect(page).toHaveURL(/\/login\?callbackUrl=%2Fscreens/);
});
