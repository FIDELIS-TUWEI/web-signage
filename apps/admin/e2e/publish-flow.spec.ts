import { expect, test } from "@playwright/test";
import { fetchManifest, pairScreen, promoTitles, signedInContext, USERS } from "./helpers";

const ORIGINAL = "Happy Hour — 2 for 1 cocktails";

test("an editor edits a promotion; only publishing changes what the screen gets", async ({
  browser,
  request,
}) => {
  // Setup: an IT manager pairs a screen at voco (the editor can't pair screens).
  const it = await signedInContext(browser, USERS.itManager);
  const { token } = await pairScreen(it.context.request, request, "voco-nairobi-airport");

  const before = await fetchManifest(request, token);
  expect(promoTitles(before)).toContain(ORIGINAL);

  // 1. Sign in as the voco content editor.
  const { page } = await signedInContext(browser, USERS.editor);

  // 2. Edit the promotion and save it as a draft.
  await page.getByRole("link", { name: "Promotions" }).first().click();
  await page.getByRole("link", { name: ORIGINAL }).click();
  const title = page.locator("#title");
  await expect(title).toHaveValue(ORIGINAL);
  const updated = `Happy Hour — 3 for 2 cocktails (${Date.now() % 100000})`;
  await title.fill(updated);
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  // Every write to the item is counted: one click must mean exactly one request.
  const writes: string[] = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && r.url().includes("/promotions/")) writes.push(r.method());
  });
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();
  expect(writes).toEqual(["PATCH"]);

  // A draft never reaches screens.
  const draft = await fetchManifest(request, token);
  expect(promoTitles(draft)).toContain(ORIGINAL);
  expect(promoTitles(draft)).not.toContain(updated);
  expect(draft.contentVersion).toBe(before.contentVersion);

  // 3. Publish.
  const publish = page.getByRole("button", { name: "Publish" });
  await expect(publish).toBeEnabled();
  const [published] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/publish")),
    publish.click(),
  ]);
  // Buttons inside the editor form must not also submit it (a parallel save would make this a 409).
  expect(published.status()).toBe(200);
  await expect(page.getByText("Published — screens will update")).toBeVisible();
  expect(writes).toEqual(["PATCH", "POST"]);

  // 4. The screen's manifest now carries the new title and a newer content version.
  await expect
    .poll(async () => promoTitles(await fetchManifest(request, token)), { timeout: 10_000 })
    .toContain(updated);
  const after = await fetchManifest(request, token);
  expect(promoTitles(after)).not.toContain(ORIGINAL);
  expect(after.contentVersion).toBeGreaterThan(before.contentVersion);

  // 5. And the change is in the audit log, attributed to the editor.
  const audit = await it.context.request.get("/api/audit?action=promotion.publish");
  expect(audit.status()).toBe(200);
  const entries = (await audit.json()) as {
    items: { entity: { label: string | null }; actor: { label: string } }[];
  };
  const entry = entries.items.find((e) => e.entity.label === updated);
  expect(entry?.actor.label).toMatch(/editor/i);
  await it.context.close();
});
