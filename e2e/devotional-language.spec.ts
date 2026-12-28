import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { mockReadingServices } from "./support/readings";

// Translation documents can have independent slugs; never guess a translated slug.
const readings = [
  { _id: "en", language: "en", title: "Walk with Him", slug: { current: "walk-with-him" }, summary: "Follow Him today." },
  { _id: "tl", language: "tl", title: "Lumakad kasama Niya", slug: { current: "lumakad-kasama-niya" }, summary: "Sumunod sa Kanya ngayon." },
].map((reading, _index, variants) => ({ ...reading, translations: variants.map(({ language, slug }) => ({ language, slug })), devotionalDate: "2026-12-22", content: reading.summary, mainScripture: { book: "JHN", chapter: 14, verseStart: 15 } }));

test("language survives browsing, reloads, copied shares, and daily navigation", async ({ page, context }, testInfo) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockReadingServices(page);
  await page.route("**/api/devotionals?*", async route => {
    const params = new URL(route.request().url()).searchParams;
    const selected = readings.filter(reading => reading.language === (params.get("lang") || "en") && (!params.get("slug") || reading.slug.current === params.get("slug")));
    await route.fulfill({ json: { date: "2026-12-22", devotions: selected, featured: [], categories: [], total: selected.length } });
  });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/devotionals?date=2026-12-22");
  await expect(page.getByRole("link", { name: /Walk with Him/ })).toBeVisible();
  await page.getByRole("button", { name: "TL (Tagalog)", exact: true }).click();
  await expect(page).toHaveURL(/lang=tl/);
  await expect(page.getByRole("link", { name: /Lumakad kasama Niya/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Walk with Him/ })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "TL (Tagalog)", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: /Lumakad kasama Niya/ }).click();
  await expect(page).toHaveURL(/\/devotionals\/lumakad-kasama-niya\?lang=tl$/);
  await expect(page.getByText("ASD · Tagalog")).toBeVisible();
  await page.getByRole("button", { name: "Copy share message", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Share message copied" })).toBeVisible();
  const message = await page.evaluate(() => navigator.clipboard.readText());
  expect(message).toContain("Debosyon Ngayon:\nLumakad kasama Niya");
  expect(message).toContain("Basahin ang debosyon ngayon:");
  expect(message).toContain("/devotionals/lumakad-kasama-niya?lang=tl&share=4");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath("tagalog-devotional.png"), fullPage: true });
  await page.getByRole("button", { name: "EN (English)", exact: true }).click();
  await expect(page).toHaveURL(/\/devotionals\/walk-with-him\?lang=en$/);
  await expect(page.getByRole("heading", { name: "Walk with Him", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "TL (Tagalog)", exact: true }).click();
  await expect(page).toHaveURL(/\/devotionals\/lumakad-kasama-niya\?lang=tl$/);
  await expect(page.getByRole("heading", { name: "Lumakad kasama Niya", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: /Today’s devotional/ }).click();
  await expect(page).toHaveURL(/\/devotion\/today\?lang=tl$/);
  await page.getByRole("button", { name: "Copy link", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("/devotion/today?lang=tl");
  await page.getByRole("link", { name: "Devotionals", exact: true }).click();
  await expect(page.getByRole("button", { name: "TL (Tagalog)", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "EN (English)", exact: true }).click();
  await expect(page.getByRole("link", { name: /Walk with Him/ })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: "TL (Tagalog)", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});
