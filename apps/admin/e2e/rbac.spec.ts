import { expect, test } from "@playwright/test";
import { signedInContext, USERS } from "./helpers";

test("a content editor cannot reach user management", async ({ browser }) => {
  const { page } = await signedInContext(browser, USERS.editor);
  await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);
  const res = await page.goto("/users");
  expect(res?.status()).toBe(404);
  expect((await page.request.get("/api/users")).status()).toBe(403);
});

test("a content editor cannot read another property's content", async ({ browser }) => {
  const { page } = await signedInContext(browser, USERS.editorArgyle);
  const { items } = (await (await page.request.get("/api/properties")).json()) as {
    items: { id: string; slug: string }[];
  };
  // The argyle editor only sees argyle…
  expect(items.map((p) => p.slug)).toEqual(["argyle-grand"]);
  // …and voco's content is indistinguishable from a missing property.
  const admin = await signedInContext(browser, USERS.itManager);
  const all = (await (await admin.context.request.get("/api/properties")).json()) as {
    items: { id: string; slug: string }[];
  };
  const voco = all.items.find((p) => p.slug === "voco-nairobi-airport")!;
  await admin.context.close();
  expect((await page.request.get(`/api/properties/${voco.id}/promotions`)).status()).toBe(404);
});
