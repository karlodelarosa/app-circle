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

test("mobile header and bottom navigation stay unchanged", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/bible");
  const header = page.locator("header").filter({ has: page.getByRole("button", { name: /Open account menu/ }) });
  await expect(header).toHaveCSS("position", "sticky");
  await expect(header).toHaveCSS("height", "72px");
  await expect(header).toHaveCSS("border-bottom-width", "1px");
  await expect(page.getByRole("navigation", { name: "Main navigation", exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: /Open account menu/ }).click();
  await expect(page.getByRole("menuitem", { name: "Community settings", exact: true })).toBeVisible();
});
