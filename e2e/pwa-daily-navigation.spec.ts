import { test, expect } from "@playwright/test";

test("installed PWA fetches current daily HTML from the network", async ({ page }) => {
  await page.goto("/sign-in");
  await page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === "activated");
  // Navigate once so the activated worker controls the page before checking daily requests.
  await page.goto("/sign-in?worker-ready=1");
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const daily = await page.goto("/devotion/today?lang=tl");
  expect(daily?.status()).toBe(200);
  expect(daily?.fromServiceWorker()).toBe(false);
  const bare = await page.goto("/devotion/today");
  expect(bare?.status()).toBe(200);
  expect(bare?.fromServiceWorker()).toBe(false);
});
