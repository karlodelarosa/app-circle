import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleDevotionals } from "./devotionals";
import { handleRequest } from "./index";
import { manilaDate } from "../src/sanity/queries";

afterEach(() => vi.unstubAllGlobals());
describe("devotional CMS endpoint", () => {
  it("uses the Manila date across the UTC day boundary", () => {
    expect(manilaDate(new Date("2026-12-21T16:00:00Z"))).toBe("2026-12-22");
    expect(manilaDate(new Date("2026-12-21T15:59:59Z"))).toBe("2026-12-21");
  });
  it("returns published CDN content and keeps private credentials on the server", async () => {
    const upstream = vi.fn().mockResolvedValue(new Response(JSON.stringify({ result: { _id: "reading" } })));
    vi.stubGlobal("fetch", upstream);
    const response = await handleDevotionals(new Request("https://circles.test/api/devotionals?slug=reading"), { SANITY_API_READ_TOKEN: "server-secret" });
    expect(await response.json()).toMatchObject({ devotions: [{ _id: "reading" }] });
    const [url, options] = upstream.mock.calls[0];
    expect(url.hostname).toBe("7nvpldws.apicdn.sanity.io");
    expect(url.pathname).toBe("/v2026-12-22/data/query/production");
    expect(url.searchParams.get("perspective")).toBe("published");
    expect(options.headers.Authorization).toBe("Bearer server-secret");
  });
  it("serves date and category queries through the worker without a public token", async () => {
    const upstream = vi.fn().mockImplementation(async () => Response.json({ result: [] }));
    vi.stubGlobal("fetch", upstream);
    const assets = vi.fn();
    const response = await handleRequest(new Request("https://circles.test/api/devotionals?category=worship&date=2026-12-22"), { ASSETS: { fetch: assets } });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ date: "2026-12-22", devotions: [], categories: [] });
    expect(assets).not.toHaveBeenCalled();
    const [url, options] = upstream.mock.calls[0];
    expect(url.searchParams.get("$categorySlug")).toBe('"worship"');
    expect(url.searchParams.get("$date")).toBe('"2026-12-22"');
    expect(options.headers).toEqual({});
    expect(response.headers.get("content-security-policy")).toBeTruthy();
  });
  it("returns a paginated library with an independent daily feature", async () => {
    const upstream = vi.fn().mockImplementation(async (url: URL) => {
      const query = url.searchParams.get("query") || "";
      return Response.json({ result: query.includes('"items"') ? { items: [{ _id: "older-reading" }], total: 8 } : query.includes('devotionCategory') ? [] : [{ _id: "daily-reading" }] });
    });
    vi.stubGlobal("fetch", upstream);
    const response = await handleDevotionals(new Request("https://circles.test/api/devotionals?view=library&date=2026-12-22&q=faith&page=2&sort=oldest"), {});
    expect(await response.json()).toMatchObject({ devotions: [{ _id: "older-reading" }], featured: [{ _id: "daily-reading" }], total: 8, page: 2, pageSize: 6 });
    const libraryCall = upstream.mock.calls.find(([url]) => url.searchParams.get("query").includes('"items"'));
    expect(libraryCall?.[0].searchParams.get("$start")).toBe("6");
    expect(libraryCall?.[0].searchParams.get("$end")).toBe("12");
    expect(libraryCall?.[0].searchParams.get("$search")).toBe('"*faith*"');
  });
  it("rejects invalid dates before reaching Sanity", async () => {
    const upstream = vi.fn(); vi.stubGlobal("fetch", upstream);
    const response = await handleDevotionals(new Request("https://circles.test/api/devotionals?date=2026-02-30"), {});
    expect(response.status).toBe(400);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("returns a retryable failure without leaking upstream errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("private internal details", { status: 401 })));
    const response = await handleDevotionals(new Request("https://circles.test/api/devotionals"), {});
    expect(response.status).toBe(502);
    expect(await response.text()).not.toContain("private internal details");
  });
});

it("resolves today's reading using the publisher's exact-date category selection", async () => {
  const upstream = vi.fn(async (_url: URL) => Response.json({ result: [{ _id: "daily-worship" }] }));
  vi.stubGlobal("fetch", upstream);
  const response = await handleDevotionals(new Request("https://circles.test/api/devotionals?view=today&date=2000-01-01&category=other"), { FACEBOOK_DEVOTIONAL_CATEGORY_SLUG: "worship" });
  expect(await response.json()).toEqual({ date: manilaDate(), devotions: [{ _id: "daily-worship" }], categories: [] });
  expect(upstream).toHaveBeenCalledTimes(1);
  const url = upstream.mock.calls[0][0] as URL;
  expect(url.searchParams.get("$categorySlug")).toBe('"worship"');
  expect(url.searchParams.get("$date")).toBe(JSON.stringify(manilaDate()));
  expect(url.searchParams.get("query")).toContain("devotionalDate == $date");
  expect(response.headers.get("cache-control")).toBe("no-store");
});
it("refuses an ambiguous daily reading instead of previewing a different devotional", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ result: [{ _id: "one" }, { _id: "two" }] })));
  const response = await handleDevotionals(new Request("https://circles.test/api/devotionals?view=today"), {});
  expect(response.status).toBe(503);
  expect(response.headers.get("cache-control")).toBe("no-store");
});

it("uses the configured daily category without falling back to an earlier reading", async () => {
  const upstream = vi.fn(async (_url: URL) => Response.json({ result: [] }));
  vi.stubGlobal("fetch", upstream);
  const response = await handleDevotionals(new Request("https://circles.test/api/devotionals?view=today"), { FACEBOOK_DEVOTIONAL_CATEGORY_SLUG: "prayer" });
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ devotions: [] });
  expect(upstream.mock.calls[0][0].searchParams.get("$categorySlug")).toBe('"prayer"');
});

it("puts the canonical daily reading first in today's featured carousel", async () => {
  const featured = [
    { _id: "another-topic", category: { slug: { current: "prayer" } } },
    { _id: "daily-reading", category: { slug: { current: "foundations" } } },
  ];
  vi.stubGlobal("fetch", vi.fn(async (url: URL) => Response.json({ result: url.searchParams.get("query")?.includes('"items"')
    ? { items: featured, total: 2 } : url.searchParams.get("query")?.includes("devotionCategory") ? [] : featured })));
  const response = await handleDevotionals(new Request("https://circles.test/api/devotionals?view=library"), {});
  expect((await response.json() as { featured: { _id: string }[] }).featured.map(r => r._id)).toEqual(["daily-reading", "another-topic"]);
});

it.each([
  [{ _id: "other", category: { slug: { current: "prayer" } } }],
  [{ _id: "one", category: { slug: { current: "foundations" } } }, { _id: "two", category: { slug: { current: "foundations" } } }],
])("does not offer a misleading daily featured CTA without one canonical reading (%j)", async (...featured) => {
  vi.stubGlobal("fetch", vi.fn(async (url: URL) => Response.json({ result: url.searchParams.get("query")?.includes('"items"')
    ? { items: featured, total: featured.length } : url.searchParams.get("query")?.includes("devotionCategory") ? [] : featured })));
  const response = await handleDevotionals(new Request("https://circles.test/api/devotionals?view=library"), {});
  expect(await response.json()).toMatchObject({ featured: [], devotions: featured });
});

it.each(["view=today", "slug=pag-asa", "view=library", "category=worship", "date=2026-12-22"])("filters %s by the requested CMS language", async (selection) => {
  const upstream = vi.fn(async (url: URL) => Response.json({ result: url.searchParams.get("query")?.includes('"items"') ? { items: [], total: 0 } : [] }));
  vi.stubGlobal("fetch", upstream);
  expect((await handleDevotionals(new Request(`https://circles.test/api/devotionals?${selection}&lang=tl`), {})).status).toBe(200);
  const calls = upstream.mock.calls.map(([url]) => url).filter(url => !url.searchParams.get("query")?.includes('devotionCategory'));
  expect(calls.length).toBeGreaterThan(0);
  for (const url of calls) {
    expect(url.searchParams.get("$language")).toBe('"tl"');
    const query = url.searchParams.get("query");
    expect(query).toContain("defined(slug[$language].current)");
    expect(query).toContain('"title": devotionalTitle[$language], "slug": slug[$language]');
    expect(query).toContain('"summary": summary[$language]');
  }
});
it("matches archived slugs in the selected language and returns both language slugs", async () => {
  const upstream = vi.fn(async (_url: URL) => Response.json({ result: null })); vi.stubGlobal("fetch", upstream);
  await handleDevotionals(new Request("https://circles.test/api/devotionals?slug=pag-asa&lang=tl"), {});
  const query = upstream.mock.calls[0][0].searchParams.get("query");
  expect(query).toContain("slug[$language].current == $slug");
  expect(query).toContain('{"language": "en", "slug": slug.en}');
  expect(query).toContain('{"language": "tl", "slug": slug.tl}');
});
it("rejects unsupported languages before querying the CMS", async () => {
  const upstream = vi.fn(); vi.stubGlobal("fetch", upstream);
  expect((await handleDevotionals(new Request("https://circles.test/api/devotionals?lang=fr"), {})).status).toBe(400);
  expect(upstream).not.toHaveBeenCalled();
});

it.each(["en", "tl"])("production daily configuration selects today's Foundations reading in %s", async (language) => {
  const { vars } = JSON.parse(readFileSync(`${process.cwd()}/wrangler.jsonc`, "utf8"));
  const reading = { _id: `daily-${language}`, language, title: "Today's reading", devotionalDate: manilaDate(), category: { slug: { current: "foundations" } } };
  vi.stubGlobal("fetch", vi.fn(async (url: URL) => Response.json({ result:
    url.searchParams.get("$categorySlug") === JSON.stringify(reading.category.slug.current)
      && url.searchParams.get("$language") === JSON.stringify(language) ? [reading] : [],
  })));
  const response = await handleDevotionals(new Request(`https://circles.test/api/devotionals?view=today&lang=${language}`), vars);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ devotions: [{ _id: `daily-${language}` }] });
});
