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
