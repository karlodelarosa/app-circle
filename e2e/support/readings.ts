import type { Page } from "@playwright/test";
import fixtures from "../fixtures/devotionals.json" with { type: "json" };

// UI tests exercise real routing/rendering against fixed data. Worker/service tests
// and post-deploy smoke checks verify the live providers independently.
export async function mockReadingServices(page: Page) {
  await page.route("**/__share/devotional-image?*", (route) => route.fulfill({ contentType: "image/jpeg", path: "public/assets/circles-devotional-default.jpg" }));
  await page.route("**/api/devotionals?*", async (route) => {
    const params = new URL(route.request().url()).searchParams;
    const date = params.get("date") || "2026-12-22";
    const slug = params.get("slug");
    if (slug) return route.fulfill({ json: { date, devotions: fixtures.filter((item) => item.slug.current === slug), categories: [] } });
    const category = params.get("category") || "";
    const query = (params.get("q") || "").toLowerCase();
    const matching = fixtures.filter((item) => item.devotionalDate <= date && (!category || item.category.slug.current === category) && (!query || item.title.toLowerCase().includes(query)));
    matching.sort((a, b) => params.get("sort") === "oldest" ? a.devotionalDate.localeCompare(b.devotionalDate) : b.devotionalDate.localeCompare(a.devotionalDate));
    const currentPage = Number(params.get("page") || 1);
    return route.fulfill({ json: { date, devotions: matching.slice((currentPage - 1) * 6, currentPage * 6), featured: fixtures.filter((item) => item.devotionalDate === date), categories: [fixtures[0].category], total: matching.length, page: currentPage, pageSize: 6 } });
  });
  await page.route("https://bible.helloao.org/api/**", async (route) => {
    const url = route.request().url();
    if (url.endsWith("/books.json")) return route.fulfill({ json: { books: [
      { id: "JHN", name: "Juan", numberOfChapters: 21 },
      { id: "EPH", name: "Mga Taga-Efeso", numberOfChapters: 6 },
    ] } });
    const match = url.match(/\/([A-Z0-9]{3})\/(\d+)\.json$/);
    if (!match) return route.abort();
    return route.fulfill({ json: { chapter: { content: Array.from({ length: 30 }, (_, index) => ({ type: "verse", number: index + 1, content: [`Test passage ${match[1]} ${match[2]}:${index + 1}.`] })) } } });
  });
}
