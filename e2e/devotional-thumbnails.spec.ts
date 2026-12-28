import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { mockReadingServices } from "./support/readings";

const jpeg = readFileSync(new URL("../public/assets/circles-devotional-default.jpg", import.meta.url));
const own = { asset: { _ref: "image-devotion-1200x630-jpg" }, alt: "Devotional artwork" };
const category = { _id: "worship", name: "Worship", slug: { current: "worship" }, coverImage: { asset: { _ref: "image-category-1200x630-jpg" }, alt: "Category artwork" } };

test("cards and reader follow devotional, category, then Circles thumbnail priority", async ({ page }, testInfo) => {
  await mockReadingServices(page);
  let current = { coverImage: own as typeof own | undefined, category: category as typeof category | undefined };
  let imagesUnavailable = false;
  await page.route("**/api/devotionals?*", async route => {
    const reading = { _id: "thumbnail", title: "Thumbnail fallback", slug: { current: "thumbnail-fallback" }, devotionalDate: "2026-12-22", content: "Read and reflect.", ...current };
    await route.fulfill({ json: { date: "2026-12-22", devotions: [reading], featured: [], categories: [], total: 1 } });
  });
  await page.route("https://cdn.sanity.io/images/**", route => imagesUnavailable ? route.abort() : route.fulfill({ contentType: "image/jpeg", body: jpeg }));
  for (const scenario of [
    { coverImage: own, category, expected: "devotion-1200x630.jpg" },
    { coverImage: undefined, category, expected: "category-1200x630.jpg" },
    { coverImage: undefined, category: undefined, expected: "/assets/circles-devotional-default.jpg" },
    { coverImage: own, category, expected: "/assets/circles-devotional-default.jpg", broken: true },
  ]) {
    current = { coverImage: scenario.coverImage, category: scenario.category };
    imagesUnavailable = !!scenario.broken;
    await page.goto("/devotionals?lang=en");
    const card = page.getByRole("link", { name: /Thumbnail fallback/ });
    await expect(card.locator("img")).toHaveAttribute("src", new RegExp(scenario.expected.replaceAll(".", "\\.")));
    await card.click();
    const cover = page.locator(".devotional-reader-main > header > img");
    await expect(cover).toHaveAttribute("src", new RegExp(scenario.expected.replaceAll(".", "\\.")));
    await expect.poll(() => cover.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  }
  await page.screenshot({ path: testInfo.outputPath("circles-default-thumbnail.png"), fullPage: true });
});
