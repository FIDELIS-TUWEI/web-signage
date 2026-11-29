import path from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { login, USERS } from "./helpers";

/**
 * Regenerates the screenshots in docs/user-guide/ from the seeded demo data:
 *   pnpm --filter @pulse/admin build
 *   DOCS_SCREENSHOTS=1 pnpm --filter @pulse/admin e2e docs-screenshots
 * Skipped in normal test runs.
 */
test.skip(
  !process.env.DOCS_SCREENSHOTS,
  "set DOCS_SCREENSHOTS=1 to regenerate the user-guide images",
);
test.use({ viewport: { width: 1280, height: 800 }, colorScheme: "light" });

const OUT = path.resolve(import.meta.dirname, "../../../docs/user-guide/img");
const SCREEN = "Lobby — left of reception";

async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
}
const shot = async (page: Page, name: string) => {
  await settle(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
};
const shotDialog = async (page: Page, name: string) => {
  await settle(page);
  await page.locator("[role=dialog]").screenshot({ path: path.join(OUT, `${name}.png`) });
};

test("user guide screenshots", async ({ page, request }) => {
  test.setTimeout(180_000);

  await page.goto("/login");
  await page.fill("#email", USERS.itManager);
  await shot(page, "01-sign-in");
  await login(page, USERS.itManager);
  await shot(page, "02-dashboard");

  // Content
  await page.goto("/promotions");
  await shot(page, "03-promotions");
  await page.getByRole("link", { name: /Happy Hour/ }).click();
  await expect(page.locator("#title")).toBeVisible();
  await page.locator("#title").fill("Happy Hour — 3 for 2 cocktails");
  await shot(page, "04-promotion-editor");
  await page.goto("/forex");
  await shot(page, "05-forex");
  await page.goto("/events");
  await shot(page, "06-events");
  await page.goto("/playlists");
  await page
    .getByRole("link", { name: /Lobby loop/ })
    .first()
    .click();
  await shot(page, "07-playlist-editor");

  // Screens: a simulated screen asks for a pairing code, the IT manager claims it.
  const start = (await (
    await request.post("/api/player/pair", {
      data: {
        device: {
          model: "HiDPT Hi3751V352",
          androidVersion: "9",
          isTv: true,
          appVersion: "1.0.0",
          resolution: "1920x1080",
        },
      },
    })
  ).json()) as { code: string; pollSecret: string };
  await page.goto(`/screens?pair=${start.code}`);
  await page.fill("#pair-name", SCREEN);
  await page.getByRole("combobox").filter({ hasText: "Choose zone" }).click();
  await page.getByRole("option", { name: "Lobby" }).click();
  await shotDialog(page, "08-pair-screen");
  await page.getByRole("button", { name: "Pair screen" }).last().click();
  await expect(page.getByText("paired").first()).toBeVisible();
  const { deviceToken } = (await (
    await request.post("/api/player/pair/status", { data: start })
  ).json()) as { deviceToken: string };
  for (let i = 0; i < 12; i++) {
    await request.post("/api/player/heartbeat", {
      headers: { authorization: `Bearer ${deviceToken}` },
      data: {
        contentVersion: 1,
        device: { appVersion: "1.0.0", model: "HiDPT Hi3751V352", androidVersion: "9" },
        telemetry: {
          uptimeSec: 3600 * 5 + i * 60,
          deviceUptimeSec: 86400 * 3,
          freeStorageMb: 5800,
          cacheMb: 240,
          appMemoryMb: 210 + (i % 4) * 3,
          availMemoryMb: 640,
          networkType: "ETHERNET",
          ip: "10.20.1.45",
          kioskActive: true,
          deviceOwner: true,
          realtime: "connected",
          lastSyncAt: new Date().toISOString(),
        },
      },
    });
  }
  await page.goto("/screens");
  await expect(page.getByText(SCREEN).first()).toBeVisible();
  await shot(page, "09-screens");
  await page.getByText(SCREEN).first().click();
  await expect(page.getByText("App memory, last 24h")).toBeVisible();
  await shotDialog(page, "10-screen-details");
  await page.keyboard.press("Escape");

  await page.goto("/preview");
  await expect(page.getByText(/Slide \d+ of \d+/).first()).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).click();
  await shot(page, "11-live-preview");
  await page.goto("/devices/download");
  await shot(page, "12-player-app");

  // People and settings
  await page.goto("/users");
  await shot(page, "13-users");
  await page
    .getByRole("button", { name: /Invite/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await shotDialog(page, "14-invite-user");
  await page.keyboard.press("Escape");
  await page.goto("/audit");
  await shot(page, "15-audit-log");
  await page.goto("/settings");
  await shot(page, "16-settings");
  await page.goto("/account");
  await shot(page, "17-account");
});
