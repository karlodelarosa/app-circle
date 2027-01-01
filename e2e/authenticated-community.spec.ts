import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { demoData } from "../src/data/demo";

test("profile reward workflows remain separate and responsive", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-12-30T04:00:00Z") });
  await page.addInitScript(({ organization, person }) => {
    const key = `circles:demo-shop:${organization}:${person}`;
    if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, JSON.stringify({
      enabled: true, eligible: true, can_earn: true, level: 3, balance: 200, reserved: 0,
      tiers: [{ id: "everyday", name: "Everyday", minimum_level: 1 }],
      items: [{ id: "coffee", title: "Coffee drink", description: "One coffee, picked up at church.",
        image_url: "/assets/devotional-table.webp", tier_id: "everyday", tier_name: "Everyday",
        minimum_level: 1, price: 100, stock: 5, active: true, version: 1 }],
      redemptions: [], transactions: [],
    }));
  }, { organization: demoData.organization.id, person: demoData.currentUser.personId });
  await page.goto("/members/demo-user?tab=rewards");
  const navigation = page.getByRole("navigation", { name: "Reward sections" });
  await expect(navigation.getByRole("link", { name: "Shop", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("region", { name: "Milestone rewards", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Request Coffee drink" })).toBeEnabled();
  for (const width of [320, 375, 393, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.getByRole("button", { name: "Request Coffee drink" })).toBeVisible();
    if (width === 393 || width === 1440) {
      await page.screenshot({ path: testInfo.outputPath(`shop-${width}.png`), fullPage: true });
      expect((await new AxeBuilder({ page }).include(".profile-page").analyze()).violations).toEqual([]);
    }
  }
  await navigation.getByRole("link", { name: "Milestones" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Milestone rewards", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Reward shop" })).toHaveCount(0);
  await page.reload();
  await expect(navigation.getByRole("link", { name: "Milestones" })).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(page.getByRole("region", { name: "Reward shop" })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("region", { name: "Milestone rewards", exact: true })).toBeVisible();
  for (const width of [320, 375, 393, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 393 || width === 1440) {
      await page.screenshot({ path: testInfo.outputPath(`milestones-${width}.png`), fullPage: true });
      expect((await new AxeBuilder({ page }).include(".profile-page").analyze()).violations).toEqual([]);
    }
  }
  await navigation.getByRole("link", { name: "Shop", exact: true }).click();
  await page.getByRole("button", { name: "Request Coffee drink" }).click();
  await page.getByRole("button", { name: "Confirm request" }).click();
  await expect(page.getByText("100 available points")).toBeVisible();
  await expect(page.getByText("Requested", { exact: true })).toBeVisible();
  await navigation.getByRole("link", { name: "Milestones" }).click();
  await navigation.getByRole("link", { name: "Shop", exact: true }).click();
  await expect(page.getByText("100 available points")).toBeVisible();
  await page.getByRole("button", { name: "Cancel request for Coffee drink" }).click();
  await page.getByLabel("Reason for cancelling").fill("Changed my mind");
  await page.getByRole("button", { name: "Cancel and return points" }).click();
  await expect(page.getByText("200 available points")).toBeVisible();
  await page.getByRole("link", { name: "View milestone rewards" }).click();
  await expect(navigation.getByRole("link", { name: "Milestones" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("button", { name: "Set a personal reward" }).click();
  const rewardTitle = "A quiet afternoon with a good book and a coffee after my next milestone";
  await page.getByLabel("What would you like to treat yourself to?").fill(rewardTitle);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Set reward", exact: true }).click();
  await expect(page.getByRole("heading", { name: rewardTitle })).toBeVisible();
  await page.setViewportSize({ width: 320, height: 900 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: `Pause ${rewardTitle}` }).click();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: `Resume ${rewardTitle}` }).click();
  await expect(page.getByText("Next: level 4", { exact: true })).toBeVisible();
  await page.goto("/members/member-2?tab=rewards&rewards=milestones");
  await expect(page.getByRole("heading", { name: "Mara Santos" })).toBeVisible();
  await expect(navigation).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("weekly challenge previews, mission details, and responsive navigation", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-12-19T04:00:00Z") });
  await page.goto("/");
  await expect(page.getByRole("link", { name: /Week 01 .*Hello, Circles!/ })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("challenge-home.png"), fullPage: true });
  await page.getByRole("link", { name: /Week 01 .*Hello, Circles!/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hello, Circles!" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete challenge" })).toBeDisabled();
  await expect(page.getByText("Opens Dec 21, 2026 · Manila time")).toBeVisible();
  await expect(page.getByText("Share a selfie of yourself.")).toBeVisible();

  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.screenshot({ path: testInfo.outputPath("challenge-detail-desktop.png"), fullPage: true });
  const detailAccessibility = await new AxeBuilder({ page }).analyze();
  expect(detailAccessibility.violations).toEqual([]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: testInfo.outputPath("challenge-detail-mobile.png"), fullPage: true });
  await page.getByRole("link", { name: "Weekly challenges", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Weekly challenges" })).toBeVisible();
  await expect(page.getByText("0 of 5 challenges released")).toBeVisible();
  await expect(page.getByRole("link", { name: /Week 03 · Jan 4–10, 2027/ })).toBeVisible();
  const listAccessibility = await new AxeBuilder({ page }).analyze();
  expect(listAccessibility.violations).toEqual([]);
  await page.goto("/");
  await page.getByRole("button", { name: "Open account menu" }).click();
  await expect(page.getByRole("menuitem", { name: "Challenges", exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("weekly challenge releases and archive retain correct dates and Bible links", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2027-01-06T04:00:00Z") });
  await page.goto("/challenges");
  await expect(page.getByText("3 of 5 challenges released")).toBeVisible();
  await page.getByRole("link", { name: /Week 03 .*Into the Word/ }).click();
  await expect(page.getByRole("link", { name: "Read John 4" })).toHaveAttribute("href", "/bible?book=JHN&chapter=4");
  await expect(page.getByText("Not completed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Complete challenge" })).toBeEnabled();
  await page.clock.setFixedTime(new Date("2027-01-25T04:00:00Z"));
  await page.goto("/challenges");
  await expect(page.getByText("5 of 5 challenges released")).toBeVisible();
  await expect(page.getByText("More challenges coming soon")).toBeVisible();
  await page.getByRole("link", { name: /Week 01 · Dec 21–27, 2026/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hello, Circles!" })).toBeVisible();
  await expect(page.getByText("Past challenge · Catch up anytime")).toBeVisible();
});

test("members can react, follow prayers, save, search, and open deep links", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Community feed" })).toBeVisible();
  await page.getByLabel("Share an update").click();
  await expect(page.getByLabel("Post audience")).toHaveValue("organization");
  await page.getByRole("heading", { name: "Community feed" }).click();

  await page.getByRole("button", { name: /show reaction counts and choices/i }).first().click();
  await page.getByRole("menuitemradio", { name: "Amen" }).click();
  await expect(page.getByRole("button", { name: /Amen\. 2 people reacted/ })).toBeVisible();

  const prayer = page.getByRole("article", { name: /Prayer request: Wisdom for a new season/ });
  await prayer.getByRole("button", { name: "Follow updates" }).click();
  await expect(prayer.getByRole("button", { name: "Following" })).toBeVisible();
  await expect(prayer.getByRole("button", { name: /Praying · 8/ })).toBeVisible();

  const update = page.getByRole("article", { name: /Update: I was reminded/ });
  await update.getByRole("button", { name: "Post actions" }).click();
  await update.getByRole("menuitem", { name: "Save post" }).click();
  await page.goto("/community-settings");
  await expect(page.getByRole("heading", { name: "Saved posts" })).toBeVisible();
  await expect(page.getByRole("link", { name: /small acts of kindness/ })).toBeVisible();

  await page.goto("/feed/feed-post-1");
  await expect(page.getByRole("heading", { name: "Community post" })).toBeVisible();
  await expect(page.getByText(/small acts of kindness can become/)).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: "Open community search" }).click();
  await page.getByRole("searchbox", { name: "Search community" }).fill("answered prayer");
  await expect(page.getByRole("article", { name: /Update: I was reminded/ })).toBeVisible();
  await expect(page.getByRole("article", { name: /Prayer request: Wisdom/ })).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test("community profiles expose privacy controls without private contact details", async ({ page }) => {
  // The mobile header fades its tagline on scroll; check contrast in the settled state.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/members");
  await expect(page.getByRole("heading", { name: "Members" })).toBeVisible();
  await expect(page.getByText(/@/)).toHaveCount(0);

  await page.getByRole("link", { name: /Karlo de la Rosa/ }).click();
  await page.getByRole("button", { name: "Edit profile" }).click();
  await page.getByLabel("Who can see your bio").selectOption("hidden");
  await page.getByLabel("Who can see your join date").selectOption("shared_circle");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("button", { name: "Edit profile" })).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((violation) => ["serious", "critical"].includes(violation.impact || "")))
    .toEqual([]);
});

test("the authenticated feed is responsive without horizontal overflow", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Community feed" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("action menus keep icons, labels, and links in compact aligned rows", async ({ page }) => {
  await page.goto("/");
  const update = page.getByRole("article", { name: /Update: I was reminded/ });
  await update.getByRole("button", { name: "Post actions" }).click();

  const feedMenu = update.getByRole("menu");
  await expect(feedMenu).toBeVisible();
  await expect(feedMenu.getByRole("menuitem", { name: "Hide from feed" })).toBeVisible();
  expect(await feedMenu.evaluate((menu) => {
    const rect = menu.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= window.innerWidth;
  })).toBe(true);
  const saveItem = feedMenu.getByRole("menuitem", { name: "Save post" });
  await expect(saveItem).toHaveCSS("display", "flex");
  await expect(saveItem).toHaveCSS("align-items", "center");
  expect(await saveItem.evaluate((item) => {
    const icon = item.querySelector("svg");
    if (!icon) return false;
    const itemRect = item.getBoundingClientRect();
    const iconRect = icon.getBoundingClientRect();
    return Math.abs(
      iconRect.top + iconRect.height / 2 - (itemRect.top + itemRect.height / 2),
    ) < 1;
  })).toBe(true);

  await page.goto("/circles/demo-group");
  await page.getByRole("button", { name: "Circle actions" }).click();
  const circleMenu = page.getByRole("menu");
  await expect(circleMenu.getByRole("menuitem", { name: "View all Circles" })).toHaveCSS(
    "display",
    "flex",
  );
});

test("compact feed keeps its heading and posts close to the composer and expands tools on demand", async ({ page }) => {
  await page.goto("/");
  const composer = page.getByRole("form", { name: "Create a community post" });
  const input = page.getByLabel("Share an update");
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(input).toBeVisible();
    expect((await composer.boundingBox())!.height).toBeLessThan(90);
    // Bible/challenge previews intentionally precede the composer. Measure feed
    // density relative to it rather than a fixed coordinate before those cards existed.
    await page.evaluate(async () => { await document.fonts.ready; await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))); });
    // The feed heading sits between the composer and the first post. Check the space
    // on each side of it so extra content or spacing cannot push posts down unnoticed.
    const gaps = () => page.evaluate(() => {
      const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
      const heading = box(".community-feed-heading");
      return {
        aboveHeading: heading.top - box('form[aria-label="Create a community post"]').bottom,
        belowHeading: box("article").top - heading.bottom,
        headingHeight: heading.height,
      };
    });
    for (const side of ["aboveHeading", "belowHeading"] as const) {
      await expect.poll(async () => (await gaps())[side]).toBeGreaterThanOrEqual(0);
      await expect.poll(async () => (await gaps())[side]).toBeLessThan(40);
    }
    expect((await gaps()).headingHeight).toBeLessThan(60);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  // Web fonts can fail to load, and fallback fonts are wider on some systems.
  await page.setViewportSize({ width: 320, height: 900 });
  const wideFont = await page.addStyleTag({ content: "* { font-family: Verdana, 'DejaVu Sans', sans-serif !important; letter-spacing: .03em !important; }" });
  await expect.poll(() => page.getByRole("button", { name: "Open community search" }).evaluate((button) => button.getBoundingClientRect().right)).toBeLessThanOrEqual(320);
  await wideFont.evaluate((style) => (style as HTMLStyleElement).remove());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "/tmp/circles-feed-mobile.png" });
  await input.fill("A thought to finish later");
  await page.getByLabel("Post audience").selectOption("demo-group");
  await page.getByRole("heading", { name: "Community feed" }).click();
  await expect(page.getByLabel("Post audience")).toHaveCount(0);
  await input.click();
  await expect(input).toHaveValue("A thought to finish later");
  await expect(page.getByLabel("Post audience")).toHaveValue("demo-group");
  await expect(composer.getByRole("button", { name: "Add photos" })).toBeVisible();
  await composer.getByRole("button", { name: "Post update" }).click();
  await expect(page.getByRole("article", { name: /A thought to finish later/ })).toBeVisible();
  await expect(page.getByLabel("Post audience")).toHaveCount(0);
  await page.getByRole("button", { name: "Open community search" }).click();
  await expect(page.getByRole("searchbox", { name: "Search community" })).toBeVisible();
  await page.getByText("More search filters").click();
  await expect(page.getByLabel("Activity type")).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.filter((violation) => ["serious", "critical"].includes(violation.impact || ""))).toEqual([]);
  await page.getByRole("button", { name: "Close community search" }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "/tmp/circles-feed-desktop.png" });
});

test("composer preserves its draft when focus leaves and keeps audience controls usable", async ({ page }) => {
  await page.goto("/");
  const composer = page.getByRole("form", { name: "Create a community post" });
  const input = page.getByLabel("Share an update");
  await input.fill("A draft for our community");
  await page.getByLabel("Post audience").selectOption("demo-group");
  await expect(composer.getByRole("button", { name: "Post update" })).toBeVisible();
  await page.screenshot({ path: "/tmp/circles-composer-expanded.png" });
  await page.getByRole("heading", { name: "Community feed" }).click();
  await expect(page.getByLabel("Post audience")).toHaveCount(0);
  await expect(input).toHaveValue("A draft for our community");
  await input.click();
  await expect(page.getByLabel("Post audience")).toHaveValue("demo-group");
  await composer.getByRole("button", { name: "Post update" }).click();
  await expect(page.getByRole("article", { name: /A draft for our community/ })).toBeVisible();
});

test("prayer composer shows the new layout and closes from the top right", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Share an update").click();
  await page.getByRole("button", { name: "Add to prayer requests" }).click();
  const dialog = page.getByRole("dialog", { name: "Prayer Request" });
  await expect(dialog.getByText("Let’s pray together.")).toBeVisible();
  await expect(dialog.getByLabel("Prayer audience")).toHaveValue("organization");
  const close = dialog.getByRole("button", { name: "Close", exact: true });
  const panelBounds = await dialog.getByRole("heading").boundingBox();
  const closeBounds = await close.boundingBox();
  expect(closeBounds!.x).toBeGreaterThan(panelBounds!.x + panelBounds!.width);
  await expect(dialog.getByRole("button", { name: "Spiritual Growth", exact: true })).toHaveAttribute("aria-pressed", "true");
  await close.click();
  await expect(dialog).toHaveCount(0);
  await page.getByLabel("Share an update").click();
  await page.getByRole("button", { name: "Add to prayer requests" }).click();
  await dialog.getByLabel("What can we pray for?").fill("Peace for our family");
  await dialog.getByLabel("Share a little more").fill("Please pray for wisdom this week.");
  await dialog.getByRole("button", { name: "Family", exact: true }).click();
  await dialog.screenshot({ path: `/tmp/circles-prayer-${page.viewportSize()!.width}.png` });
  expect(await dialog.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Share Prayer Request", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test('challenge completion shares a tagged photo story, survives reload, and can be deleted', async ({ page }, testInfo) => {
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.clock.install({time:new Date('2026-12-22T04:00:00Z')});
  const errors: string[] = []; page.on('pageerror',error => errors.push(error.message));
  await page.goto('/challenges/demo-challenge-1');
  await page.getByRole('button',{name:'Complete challenge',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Share your challenge story'})).toBeVisible();
  await expect(page.getByLabel('Share an update')).toHaveValue('');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(page.getByText('Not completed')).toBeVisible();
  await page.getByRole('button',{name:'Complete challenge',exact:true}).click();
  await page.getByLabel('Share an update').fill('Hello, Circle! I am excited to grow with you.');
  await expect(page.getByLabel('Post audience')).toHaveValue('demo-group');
  await page.locator('input[type=file]').setInputFiles('public/assets/devotional-table.webp');
  await page.getByLabel('Describe devotional-table.webp').fill('My introduction selfie');
  const originalViewport = page.viewportSize()!;
  await page.setViewportSize({width:320,height:900});
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize(originalViewport);
  await page.screenshot({path:testInfo.outputPath('challenge-composer.png'),fullPage:true});
  const accessibility = await new AxeBuilder({page}).analyze(); expect(accessibility.violations).toEqual([]);
  await page.getByRole('button',{name:'Share & complete challenge'}).click();
  await expect(page.getByRole('dialog',{name:'Challenge Completed!'})).toBeVisible();
  await page.getByRole('dialog',{name:'Challenge Completed!'}).screenshot({path:testInfo.outputPath('challenge-celebration.png')});
  await page.getByRole('link',{name:'Back to feed',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Community post',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Weekly Challenge · Week 01 · Hello, Circles!',exact:true})).toBeVisible();
  await expect(page.getByRole('img',{name:'My introduction selfie'})).toBeVisible();
  await page.reload();
  await expect(page.getByText('Hello, Circle! I am excited to grow with you.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Post actions'}).click();
  await page.getByRole('menuitem',{name:'Save post'}).click();
  await page.goto('/community-settings');
  await expect(page.getByRole('link',{name:'Hello, Circle! I am excited to grow with you.'})).toBeVisible();
  await page.goto('/members/demo-user');
  await expect(page.getByRole('link',{name:'Weekly Challenge · Week 01 · Hello, Circles!',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Achievements',exact:true}).click();
  await expect(page.getByText('1 weekly challenges completed')).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('profile-achievements.png'),fullPage:true});
  expect((await new AxeBuilder({page}).analyze()).violations).toEqual([]);
  await page.getByRole('region',{name:'1 weekly challenges completed'}).getByRole('link',{name:/Hello, Circles!/}).click();
  await expect(page.getByRole('dialog',{name:'Hello, Circles!'})).toBeVisible();
  await page.getByRole('link',{name:'View submission',exact:true}).click();
  await page.goto('/gatherings/meeting-1');
  await expect(page.getByRole('region',{name:'Gathering weekly challenge'})).toBeVisible();
  await page.getByRole('link',{name:'View Circle responses',exact:true}).click();
  await expect(page.getByRole('link',{name:'Weekly Challenge · Week 01 · Hello, Circles!',exact:true})).toBeVisible();
  await page.getByRole('article',{name:'Update: Hello, Circle! I am excited to grow with you.',exact:true}).getByRole('button',{name:'Post actions'}).click();
  await page.getByRole('menuitem',{name:'Hide this post'}).click();
  await page.goto('/challenges/demo-challenge-1');
  await expect(page.getByText('Completed',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Unhide my submission'}).click();
  await expect(page.getByRole('heading',{name:'Community post',exact:true})).toBeVisible();
  await page.goto('/challenges/demo-challenge-1');
  await page.getByRole('button',{name:'View my submission'}).click();
  await page.getByRole('button',{name:'Post actions'}).click();
  await page.getByRole('menuitem',{name:'Edit update'}).click();
  await page.getByRole('textbox',{name:'Edit update'}).fill('Updated introduction for my Circle.');
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.reload();
  await expect(page.getByText('Updated introduction for my Circle.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Remove photo: My introduction selfie'}).click();
  await expect(page.getByText('Keep at least one photo for this challenge, or delete the submission.')).toBeVisible();
  page.once('dialog',dialog => dialog.accept());
  await page.getByRole('button',{name:'Post actions'}).click();
  await page.getByRole('menuitem',{name:'Delete update'}).click();
  await page.goto('/challenges/demo-challenge-1');
  await expect(page.getByRole('button',{name:'Complete challenge',exact:true})).toBeEnabled();
  expect(errors).toEqual([]);
});
