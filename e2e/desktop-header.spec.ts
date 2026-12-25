import { expect, test } from "@playwright/test";
import { mockReadingServices } from "./support/readings";

test.setTimeout(120000);
test.use({ baseURL: "http://127.0.0.1:4174" });
test.beforeEach(async ({ page }) => mockReadingServices(page));

test("desktop controls float without a header row or content collisions", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Desktop layout only");
  for (const width of [1024, 1280, 1536]) {
    await page.setViewportSize({ width, height: 1000 });
    for (const path of ["/", "/bible", "/devotionals", "/devotionals/more-than-an-emotion", "/gatherings", "/circles", "/prayer", "/community-settings", "/gatherings/meeting-1", "/circles/demo-group", "/members", "/connections", "/content", "/more", "/challenges"]) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      const account = page.getByRole("button", { name: /Open account menu/ });
      await expect(account).toBeVisible();
      await expect(page.getByText("Participation, not administration.")).toHaveCount(0);
      const header = page.locator("header").filter({ has: account });
      await expect(header).toHaveCSS("position", "fixed");
      await expect(header).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(header).toHaveCSS("border-bottom-width", "0px");
      await expect(header).toHaveCSS("box-shadow", "none");
      expect((await page.locator(".app-content").boundingBox())!.y).toBe(0);
      await expect.poll(() => page.locator(".app-content").evaluate((main) => {
        const controls = [...document.querySelectorAll(".app-global-header button")].map((element) => element.getBoundingClientRect());
        return [...main.querySelectorAll("h1,h2,a,button,input,select")].filter((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const box = element.matches("h1,h2") ? range.getBoundingClientRect() : element.getBoundingClientRect();
          return box.width > 0 && box.height > 0 && controls.some((control) => box.left < control.right && box.right > control.left && box.top < control.bottom && box.bottom > control.top);
        }).map((element) => element.textContent?.slice(0,60));
      })).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if ((width === 1536 && path === "/") || (width === 1024 && path === "/prayer"))
        await page.screenshot({ path: testInfo.outputPath(`header-${width}-${path === "/" ? "home" : "prayer"}.png`) });
    }
  }
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Activity", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Open account menu/ }).click();
  await expect(page.getByRole("menuitem", { name: "Community settings", exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("desktop-floating-controls.png") });
});

test("mobile header and bottom navigation follow the compact layout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/bible");
  const header = page.locator("header").filter({ has: page.getByRole("button", { name: /Open account menu/ }) });
  await expect(header).toHaveCSS("position", "sticky");
  await expect(header).toHaveCSS("height", "88px");
  await expect(header).toHaveCSS("border-bottom-width", "0px");
  await expect(page.getByRole("navigation", { name: "Main navigation", exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: /Open account menu/ }).click();
  await expect(page.getByRole("menuitem", { name: "Community settings", exact: true })).toBeVisible();
});

test("desktop profile starts as a matching circle and expands without moving page content", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name.includes("mobile"), "Desktop interaction");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/bible", { waitUntil: "domcontentloaded" });
  const account = page.getByRole("button", { name: /Open account menu/ });
  const bell = page.getByRole("button", { name: "Notifications", exact: true });
  await page.mouse.move(300, 300);
  await expect(account).toHaveCSS("width", "44px");
  await expect(account).toHaveCSS("height", "44px");
  await expect(bell).toHaveCSS("width", "44px");
  await expect(bell).toHaveCSS("height", "44px");
  await expect(account.locator(".profile-info")).toHaveCSS("opacity", "0");
  await expect(page.locator(".app-global-header")).toHaveCSS("padding-right", "0px");
  expect((await account.boundingBox())!.x + (await account.boundingBox())!.width).toBe(1400);
  const clearance = () => page.locator(".app-global-header").evaluate(e => e.closest<HTMLElement>(".min-h-screen")!.style.getPropertyValue("--app-controls-clearance"));
  const initialClearance = await clearance();
  const heading = page.getByRole("heading", { level: 1, name: "Bible", exact: true });
  await page.evaluate(() => document.fonts.ready);
  const before = await heading.boundingBox();
  await account.hover();
  await expect(account).toHaveCSS("width", "264px");
  await expect(account.locator(".profile-info")).toHaveCSS("opacity", "1");
  await expect(account).toHaveCSS("background-color", "rgba(252, 250, 245, 0.78)");
  expect(await clearance()).toBe(initialClearance);
  expect(await heading.boundingBox()).toEqual(before);
  await page.screenshot({ path: testInfo.outputPath("profile-expanded-glass.png") });
  await bell.hover();
  await expect(account).toHaveAttribute("data-preview", "true");
  await expect(account).toHaveCSS("width", "264px");
  await page.mouse.move(300,300);
  await expect(account).toHaveCSS("width", "44px");
  await page.keyboard.press("Tab"); await account.focus();
  await expect(account).toHaveCSS("width", "264px");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Community settings", exact: true })).toBeVisible();
  await bell.click({ delay: 100 });
  await expect(page.getByRole("heading", { name: "Activity", exact: true })).toBeVisible();
  await expect(account).toHaveAttribute("aria-expanded", "false");
  const notificationPanel = page.getByRole("menu");
  const panelPosition = await notificationPanel.boundingBox();
  await expect(account).toHaveCSS("width", "44px");
  expect(await notificationPanel.boundingBox()).toEqual(panelPosition);
});

test("composer expands smoothly, preserves drafts, and respects reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  await expect(page.getByRole("complementary", { name: "Community summaries" })).toHaveCSS("position", "sticky");
  await expect(page.getByRole("complementary", { name: "Community summaries" })).toHaveCSS("top", "24px");
  const composer = page.getByRole("form", { name: "Create a community post" });
  const input = composer.getByRole("textbox", { name: "Share an update" });
  await input.click();
  const expansion = await composer.evaluate((element) => element.getAnimations().map((animation) => ({
    duration: animation.effect?.getTiming().duration,
    heights: (animation.effect as KeyframeEffect)?.getKeyframes().map((frame) => frame.height),
  })));
  expect(expansion.some((animation) => Number(animation.duration) > 0 && Number.parseFloat(String(animation.heights?.[0])) < Number.parseFloat(String(animation.heights?.at(-1))))).toBe(true);
  await expect(input).toHaveCSS("box-shadow", "none");
  await expect(input).toHaveCSS("outline-style", "none");
  await input.fill("Keep my draft while I look at the feed.");
  await page.getByRole("heading", { name: "Community feed", exact: true }).click();
  await input.click();
  await expect(input).toHaveValue("Keep my draft while I look at the feed.");
  await page.getByRole("heading", { name: "Community feed", exact: true }).click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await input.click();
  expect(await composer.evaluate((element) => element.getAnimations().filter((animation) =>
    (animation.effect as KeyframeEffect)?.getKeyframes().some((frame) => frame.height),
  ).length)).toBe(0);
  await expect(composer.getByRole("button", { name: "Post update" })).toBeEnabled();
});
