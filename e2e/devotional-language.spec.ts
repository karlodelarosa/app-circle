import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
import { mockReadingServices } from "./support/readings";

// Translation documents can have independent slugs; never guess a translated slug.
const readings = [
  { _id: "en", language: "en", title: "Walk with Him", slug: { current: "walk-with-him" }, summary: "Follow Him today." },
  { _id: "tl", language: "tl", title: "Lumakad kasama Niya", slug: { current: "lumakad-kasama-niya" }, summary: "Sumunod sa Kanya ngayon." },
].map((reading, _index, variants) => ({ ...reading, translations: variants.map(({ language, slug }) => ({ language, slug })), devotionalDate: "2026-12-22", content: reading.summary, mainScripture: { book: "JHN", chapter: 14, verseStart: 15 } }));

test("language survives browsing, reloads, copied shares, and daily navigation", async ({ page, context, isMobile }, testInfo) => {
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
  if (isMobile) {
    await page.getByRole("button", { name: "Copy link", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("/devotionals/lumakad-kasama-niya?lang=tl&share=5");
  } else {
    await page.getByRole("button", { name: "Copy share message", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Share message copied" })).toBeVisible();
    const message = await page.evaluate(() => navigator.clipboard.readText());
    expect(message).toContain("Debosyon Ngayon:\nLumakad kasama Niya");
    expect(message).toContain("Basahin ang debosyon ngayon:");
    expect(message).toContain("/devotionals/lumakad-kasama-niya?lang=tl&share=5");
  }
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
  await page.getByRole("button", { name: "Copy share message", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Share message copied" })).toBeVisible();
  const dailyMessage = await page.evaluate(() => navigator.clipboard.readText());
  expect(dailyMessage).toContain("/devotionals/lumakad-kasama-niya?lang=tl&share=5");
  expect(dailyMessage).not.toContain("/devotion/today");
  await page.getByRole("link", { name: "Devotionals", exact: true }).click();
  await expect(page.getByRole("button", { name: "TL (Tagalog)", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "EN (English)", exact: true }).click();
  await expect(page.getByRole("link", { name: /Walk with Him/ })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: "TL (Tagalog)", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(errors).toEqual([]);
});

test("Tagalog devotional loads ASD verse 13 for the CMS's 2 Corinthians 13:14", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockReadingServices(page);
  const reference = { book: "2CO", chapter: 13, verseStart: 14 };
  await page.route("**/api/devotionals?*", route => route.fulfill({ json: {
    date: "2026-12-28", categories: [], devotions: [{ ...readings[1], mainScripture: reference, companionScriptures: [reference] }],
  } }));
  // Match the real ASD chapter: there is no verse 14; verses 12–13 are merged.
  await page.route("https://bible.helloao.org/api/tgl_bib/2CO/13.json", route => route.fulfill({ json: { chapter: {
    content: Array.from({ length: 13 }, (_, index) => ({ type: "verse", number: index + 1, content: [`ASD test verse ${index + 1}.`] })),
  } } }));
  await page.goto("/devotion/today?lang=tl");
  const scripture = page.getByRole("region", { name: "2 Corinthians 13:13", exact: true });
  await expect(scripture).toContainText("ASD test verse 13.");
  await expect(scripture.locator("sup")).toHaveText(["13"]);
  await expect(scripture).toContainText("2 Corinthians 13:14 corresponds to 2 Corinthians 13:13");
  await expect(scripture.getByRole("alert")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Further Reading", exact: true }).getByRole("link", { name: "2 Corinthians 13:13" })).toHaveAttribute("href", "/bible?book=2CO&chapter=13&verse=13&translation=asd");
  // The message action is available with the wider reader controls.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("button", { name: "Copy share message", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Share message copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("Pangunahing Babasahin: 2 Corinthians 13:13");
});

test("the bare daily URL defaults to Tagalog on every visit", async ({ page }) => {
  await mockReadingServices(page);
  await page.route("**/api/devotionals?*", route => {
    const language = new URL(route.request().url()).searchParams.get("lang");
    return route.fulfill({ json: { date: "2026-12-28", categories: [], devotions: readings.filter(reading => reading.language === language) } });
  });
  await page.goto("/devotion/today");
  await expect(page.getByRole("heading", { level: 1, name: "Lumakad kasama Niya" })).toBeVisible();
  await expect(page.getByRole("button", { name: "TL (Tagalog)", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "EN (English)", exact: true }).click();
  await expect(page).toHaveURL(/lang=en$/);
  await expect(page.getByRole("heading", { level: 1, name: "Walk with Him" })).toBeVisible();
  await page.goto("/devotion/today");
  await expect(page.getByRole("heading", { level: 1, name: "Lumakad kasama Niya" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Lumakad kasama Niya" })).toBeVisible();
});
