import { mockReadingServices } from "./support/readings";
import { expect as baseExpect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// These flows include several reloads, responsive screenshots, and accessibility scans.
const expect = baseExpect.configure({ timeout: 15000 });
test.setTimeout(120000);

// Use the existing signed-in demo server with deterministic provider fixtures.
test.use({ baseURL: "http://127.0.0.1:4174" });
test.beforeEach(async ({ page }) => mockReadingServices(page));

test("published Sanity devotionals load by date, topic, and slug", async ({ page, context, isMobile }, testInfo) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  if (!isMobile) await page.setViewportSize({ width: 1536, height: 1000 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/devotionals?date=2026-12-22", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { level: 1, name: "Devotionals" })).toHaveClass("sr-only");
  await expect(page.getByRole("region", { name: "Featured devotional", exact: true })).toBeVisible();
  await page.getByRole("link", { name: /More Than an Emotion/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "More Than an Emotion" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Summary", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Devotional content" })).toBeVisible();
  await expect(page.getByRole("link", { name: "John 14:15–17" })).toBeVisible();
  await expect(page.getByRole("link", { name: "John 14:15–17" })).toHaveAttribute("href", "#main-reading");
  const mainScripture = page.getByRole("region", { name: "John 14:15–17", exact: true });
  await expect(mainScripture).toContainText("Berean Standard Bible", { timeout: 15000 });
  await expect(mainScripture.locator("sup")).toHaveText(["15", "16", "17"]);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Link copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("http://127.0.0.1:4174/devotionals/more-than-an-emotion?lang=en&share=5");
  if (!isMobile) {
    await page.getByRole("button", { name: "Copy share message", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Share message copied" })).toBeVisible();
    const message = await page.evaluate(() => navigator.clipboard.readText());
    expect(message).toMatch(/^Today’s Devotional:\nMore Than an Emotion\n\nMain Reading: John 14:15–17\n\n/);
    expect(message).toContain("Holy Spirit");
    expect(message).toMatch(/\n\nRead today’s devotional:\nhttp:\/\/127\.0\.0\.1:4174\/devotionals\/more-than-an-emotion\?lang=en&share=5\n\nCircles by ELGC$/);
  }
  await expect(page.getByRole("region", { name: "Personal reflection", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Prayer Guide", exact: true })).toContainText("Start with gratitude");
  await expect(page.getByRole("region", { name: "Further Reading", exact: true }).getByRole("link", { name: "Ephesians 1:13–14" })).toHaveAttribute("href", "/bible?book=EPH&chapter=1&verse=13-14");
  if (isMobile) {
    const shortcuts = page.getByRole("button", { name: "Go to section", exact: true });
    await expect(shortcuts).toHaveAttribute("aria-expanded", "false");
    await shortcuts.click();
    await expect(shortcuts).toHaveAttribute("aria-expanded", "true");
    await page.screenshot({ path: testInfo.outputPath("devotional-shortcuts-open.png") });
  }
  const sectionNavigation = page.getByRole("navigation", { name: isMobile ? "Reading sections" : "In this reading", exact: true });
  await sectionNavigation.getByRole("link", { name: "Prayer Guide", exact: true }).click();
  await expect(page.getByRole("region", { name: "Prayer Guide", exact: true })).toBeInViewport();
  await page.goto(page.url().split("#")[0], { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { level: 1, name: "More Than an Emotion" })).toBeVisible();
  const accessibility = await new AxeBuilder({ page }).analyze();
  expect(accessibility.violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath(isMobile ? "devotional-reading-mobile.png" : "devotional-reading-desktop.png"), fullPage: true });
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.goto("/devotionals?date=2026-12-22", { waitUntil: "domcontentloaded" });
  const topic = page.getByRole("combobox", { name: "Topic", exact: true });
  await expect(topic.locator("option")).not.toHaveCount(1);
  await topic.selectOption({ index: 1 });
  await expect(page.getByRole("link", { name: /More Than an Emotion/ })).toBeVisible();
  await page.getByLabel("Reading date").fill("2000-01-01");
  await expect(page.getByText("No devotional for this selection yet")).toBeVisible();
  await page.goto("/devotionals/nonexistent-circles-test", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Devotional not found" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("devotional landing browses the date-limited library with search and topic controls", async ({ page, isMobile }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (!isMobile) await page.setViewportSize({ width: 1536, height: 1100 });
  await page.goto("/devotionals?date=2026-12-22", { waitUntil: "domcontentloaded" });
  const latest = page.getByRole("region", { name: "Latest devotionals", exact: true });
  await expect(latest.getByRole("link", { name: /More Than an Emotion/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Better That He Goes/ })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Featured devotional" })).toBeVisible();
  await page.getByRole("button", { name: "Worship", exact: true }).click();
  await expect(page).toHaveURL(/category=worship/);
  await expect(latest.getByRole("link", { name: /More Than an Emotion/ })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search devotionals" }).fill("Better");
  await page.getByRole("searchbox", { name: "Search devotionals" }).press("Enter");
  await expect(page.getByText("No devotional for this selection yet")).toBeVisible();
  await page.getByLabel("Reading date", { exact: true }).fill("2026-12-23");
  await expect(latest.getByRole("link", { name: /Better That He Goes/ })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search devotionals" }).fill("");
  await page.getByRole("searchbox", { name: "Search devotionals" }).press("Enter");
  await expect(page).not.toHaveURL(/[?&]q=/);
  await expect(latest.getByRole("link")).toHaveCount(2);
  await page.getByRole("combobox", { name: "Sort by" }).selectOption("oldest");
  await expect(latest.getByRole("link").first()).toContainText("More Than an Emotion");
  await expect(latest.getByRole("link")).toHaveCount(2);
  await page.goto("/devotionals?date=2026-12-22", { waitUntil: "domcontentloaded" });
  await expect(latest.getByRole("link", { name: /More Than an Emotion/ })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath(isMobile ? "devotional-landing-mobile.png" : "devotional-landing-desktop.png"), fullPage: true });
  for (const width of [320, 768, 1536]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test("shared devotional opens publicly with mobile section shortcuts", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:4173/devotionals/more-than-an-emotion?lang=en&share=5");
  await expect(page.getByRole("heading", { level: 1, name: "More Than an Emotion" })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveCount(0);
  const shortcuts = page.getByRole("button", { name: "Go to section", exact: true });
  await expect(shortcuts).toHaveAttribute("aria-expanded", "false");
  await shortcuts.click();
  const navigation = page.getByRole("navigation", { name: "Reading sections", exact: true });
  await expect(navigation.getByRole("link", { name: "Prayer Guide", exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("public-devotional-shortcuts.png") });
  await navigation.getByRole("link", { name: "Prayer Guide", exact: true }).click();
  await expect(shortcuts).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("region", { name: "Prayer Guide", exact: true })).toBeInViewport();
  await shortcuts.click();
  await shortcuts.press("Escape");
  await expect(shortcuts).toHaveAttribute("aria-expanded", "false");
  const accessibility = await new AxeBuilder({ page }).analyze();
  expect(accessibility.violations).toEqual([]);
  expect(errors).toEqual([]);
});

test("copies the cover as a PNG and keeps icon-only download available", async ({ page, context, isMobile }) => {
  await page.setViewportSize({ width: isMobile ? 390 : 1536, height: 1000 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/devotionals");
  const jpeg = await page.evaluate(() => { const canvas = document.createElement("canvas"); canvas.width = 8; canvas.height = 8; const ctx = canvas.getContext("2d")!; ctx.fillStyle = "#596044"; ctx.fillRect(0, 0, 8, 8); return canvas.toDataURL("image/jpeg").split(",")[1]; });
  await page.route("**/__share/devotional-image?*", (route) => route.fulfill({ contentType: "image/jpeg", body: Buffer.from(jpeg, "base64") }));
  await page.goto("/devotionals/more-than-an-emotion");
  const copy = page.getByRole("button", { name: "Copy share image", exact: true });
  await expect(copy).toBeEnabled();
  await expect(copy).toHaveText("");
  await expect(copy).toHaveAttribute("title", /Copy share image/);
  await copy.click();
  await expect(page.getByRole("status").filter({ hasText: "Share image copied" })).toBeVisible();
  const types = await page.evaluate(async () => (await navigator.clipboard.read())[0].types);
  expect(types).toContain("image/png");
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download image", exact: true }).click();
  expect((await downloadPromise).suggestedFilename()).toBe("more-than-an-emotion.jpg");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("phone reader keeps compact share actions and a collapsed full-width section dropdown", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/devotionals/more-than-an-emotion");
  const article = page.locator(".devotional-detail");
  const link = page.getByRole("button", { name: "Copy link" });
  const image = page.getByRole("button", { name: "Copy share image", exact: true });
  const message = page.getByRole("button", { name: "Copy share message", exact: true });
  const toggle = page.getByRole("button", { name: "Go to section", exact: true });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(image).toBeVisible();
  await expect(message).toBeVisible();
  await expect(message).toHaveText("");
  await expect(link).toHaveText("");
  await expect(image).toHaveText("");
  await expect(page.getByRole("link", { name: "Back", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Download image", exact: true })).toBeHidden();
  const summary = page.getByRole("region", { name: "Summary", exact: true });
  await page.evaluate(() => document.fonts.ready);
  const summaryBox = (await summary.boundingBox())!;
  const toggleBox = (await toggle.boundingBox())!;
  expect(toggleBox.y - summaryBox.y - summaryBox.height).toBeCloseTo(16, 0);
  expect(toggleBox.width).toBeCloseTo((await article.boundingBox())!.width, 0);
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    const a = (await link.boundingBox())!;
    const b = (await image.boundingBox())!;
    const category = (await page.locator(".devotional-category").boundingBox())!;
    expect(Math.abs(category.y + category.height / 2 - a.y - a.height / 2)).toBeLessThan(2);
    expect(a.y).toBe(b.y);
    expect((await message.boundingBox())!.y).toBe(a.y);
    expect(a.x + a.width).toBeLessThanOrEqual(b.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: testInfo.outputPath("mobile-reader-refined.png"), fullPage: true });
  await toggle.click();
  await page.getByRole("navigation", { name: "Reading sections", exact: true }).getByRole("link", { name: "Prayer Guide", exact: true }).click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("region", { name: "Prayer Guide", exact: true })).toBeInViewport();
  await expect(page.getByRole("region", { name: "Devotional content", exact: true })).toBeVisible();
});

test("mobile brand stays at the top and shrinks on scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/devotionals/more-than-an-emotion");
  await expect(page.getByRole("heading", { level: 1, name: "More Than an Emotion" })).toBeVisible();
  const header = page.locator(".app-global-header");
  const logo = header.locator(".app-brand img");
  await expect(logo).toHaveCSS("width", "40px");
  await page.mouse.wheel(0, 600);
  await expect(header).toHaveCSS("height", "64px");
  await expect(logo).toHaveCSS("width", "30px");
  expect((await header.boundingBox())!.y).toBe(0);
  await page.mouse.wheel(0, -2000);
  await expect(header).toHaveCSS("height", "88px");
});
