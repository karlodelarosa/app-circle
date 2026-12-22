import { mockReadingServices } from "./support/readings";
import { expect as baseExpect, test } from "@playwright/test";

// These flows include several reloads, responsive screenshots, and accessibility scans.
const expect = baseExpect.configure({ timeout: 15000 });
test.setTimeout(120000);

test.use({ baseURL: "http://127.0.0.1:4174" });
test.beforeEach(async ({ page }) => mockReadingServices(page));

test("Bible links override resume and keep URL filters synchronized", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/bible?book=JHN&chapter=1", { waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("Chapter text")).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("combobox", { name: "Book", exact: true })).toHaveValue("JHN");

  await page.goto("/bible?book=EPH&chapter=1", { waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("Chapter text")).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("combobox", { name: "Book", exact: true })).toHaveValue("EPH");
  await expect(page.getByRole("combobox", { name: "Chapter", exact: true })).toHaveValue("1");
  await expect(page.getByLabel("Chapter text").locator("sup").first()).toHaveText("1");

  await page.goto("/bible?book=EPH&chapter=1&verse=13-14", { waitUntil: "domcontentloaded" });
  await expect(page.getByLabel("Chapter text").locator("sup")).toHaveText(["13", "14"], { timeout: 15000 });
  await page.reload();
  await expect(page.getByLabel("Chapter text").locator("sup")).toHaveText(["13", "14"], { timeout: 15000 });
  await page.screenshot({ path: testInfo.outputPath("ephesians-verse-filter.png"), fullPage: true });
  await page.getByRole("combobox", { name: "Chapter", exact: true }).selectOption("2");
  await expect(page).toHaveURL(/book=EPH&chapter=2$/);
  await expect(page.getByLabel("Chapter text").locator("sup").first()).toHaveText("1", { timeout: 15000 });
  await page.goBack();
  await expect(page.getByLabel("Chapter text").locator("sup")).toHaveText(["13", "14"], { timeout: 15000 });

  await page.goto("/devotionals/more-than-an-emotion", { waitUntil: "domcontentloaded" });
  await page.getByRole("link", { name: "Ephesians 1:13–14", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Book", exact: true })).toHaveValue("EPH");
  await expect(page.getByLabel("Chapter text").locator("sup")).toHaveText(["13", "14"], { timeout: 15000 });
  expect(errors).toEqual([]);
});

test("BSB and ASV load and replace NIV in the Bible selector", async ({ page }) => {
  await page.goto("/bible?translation=bsb&book=JHN&chapter=1&verse=1-2");
  const translation = page.getByRole("combobox", { name: "Translation", exact: true });
  await expect(translation.locator("option")).toHaveText(["BSB", "ASV", "ASD"]);
  await expect(page.getByLabel("Chapter text").locator("sup")).toHaveText(["1", "2"]);
  await translation.selectOption("asv");
  await expect(page).toHaveURL(/translation=asv&book=JHN&chapter=1&verse=1-2$/);
  await expect(page.getByLabel("Chapter text").locator("sup")).toHaveText(["1", "2"]);
  await expect(page.getByText("American Standard Version (1901). Public domain.")).toBeVisible();
  await page.reload();
  await expect(translation).toHaveValue("asv");
  await expect(page.getByLabel("Chapter text")).toBeVisible();
});
