import { afterEach, describe, expect, it, vi } from "vitest";
import { handleRequest } from "./index";

const shell = '<html><head><title>Circles</title><meta name="description" content="Generic description" /></head><body><div id="root"></div></body></html>';
const reading = { title: 'Faith & "Hope"', slug: { current: "faith-and-hope" }, summary: [{ _type: "block", children: [{ _type: "span", text: 'A faithful <response> to God.' }] }], coverImage: { asset: { _ref: "image-abc123-1600x900-jpg" }, alt: "Morning light" } };
afterEach(() => vi.unstubAllGlobals());
async function request(result: unknown = reading, method = "GET") {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json({ result })));
  return handleRequest(new Request("https://circles.test/devotionals/faith-and-hope?source=copy", { method }), { ASSETS: { fetch: async () => new Response(shell, { headers: { "content-type": "text/html", etag: '"old-shell"' } }) } });
}
describe("devotional sharing metadata", () => {
  it("provides each reading's thumbnail, escaped title, rich-text summary, and canonical URL in initial HTML", async () => {
    const response = await request();
    const html = await response.text();
    const document = new DOMParser().parseFromString(html, "text/html");
    expect(document.title).toBe('Today’s Devotional: Faith & "Hope" | Circles by ELGC');
    expect(document.querySelector('meta[property="og:description"]')?.getAttribute("content")).toBe('A faithful <response> to God.');
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe("https://circles.test/devotionals/faith-and-hope?share=5");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://circles.test/devotionals/faith-and-hope");
    expect(document.querySelector('meta[property="og:title"]')?.getAttribute("content")).toBe('Today’s Devotional: Faith & "Hope" | Circles by ELGC');
    expect(document.querySelector('meta[name="twitter:title"]')?.getAttribute("content")).toBe('Today’s Devotional: Faith & "Hope" | Circles by ELGC');
    const image = document.querySelector('meta[property="og:image"]')?.getAttribute("content");
    expect(image).toBe("https://circles.test/__share/devotional-image?slug=faith-and-hope&v=5");
    expect(document.querySelector('meta[property="og:image:type"]')?.getAttribute("content")).toBe("image/jpeg");
    expect(document.querySelector('meta[property="og:image:width"]')?.getAttribute("content")).toBe("1200");
    expect(document.querySelector('meta[property="og:image:height"]')?.getAttribute("content")).toBe("630");
    expect(document.querySelector('meta[name="twitter:image"]')?.getAttribute("content")).toBe(image);
    expect(document.querySelectorAll('meta[name="description"]')).toHaveLength(1);
    expect(document.querySelector("response")).toBeNull();
    expect(response.headers.has("etag")).toBe(false);
  });
  it("supports legacy summaries and a fallback image when a cover is missing", async () => {
    const response = await request({ ...reading, summary: "An earlier plain-text summary.", coverImage: null });
    const html = new DOMParser().parseFromString(await response.text(), "text/html");
    expect(html.querySelector('meta[property="og:description"]')?.getAttribute("content")).toBe("An earlier plain-text summary.");
    expect(html.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe("https://circles.test/__share/devotional-image?slug=faith-and-hope&v=5");
  });
  it("keeps the SPA's missing-reading behavior", async () => {
    expect(await (await request(null)).text()).toBe(shell);
  });
  it("returns metadata headers without a body for HEAD requests", async () => {
    const response = await request(reading, "HEAD");
    expect(await response.text()).toBe("");
    expect(response.headers.get("content-type")).toContain("text/html");
  });
});

const jpeg = new Uint8Array([255,216,255,217]);
const imageEnv = { ASSETS: { fetch: vi.fn(async (_request: Request) => new Response(jpeg, { headers: { "content-type": "image/jpeg" } })) } };
it("serves a published devotional thumbnail as a public same-origin JPEG", async () => {
  const upstream = vi.fn(async (url: string) => String(url).includes("/data/query/")
    ? Response.json({ result: reading })
    : new Response(jpeg, { headers: { "content-type": "image/jpeg", "set-cookie": "private=value" } }));
  vi.stubGlobal("fetch", upstream);
  const response = await handleRequest(new Request("https://circles.test/__share/devotional-image?slug=faith-and-hope&v=5"), imageEnv);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("image/jpeg");
  expect(response.headers.get("access-control-allow-origin")).toBe("*");
  expect(response.headers.get("cache-control")).toContain("public");
  expect(response.headers.has("set-cookie")).toBe(false);
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg);
  expect(upstream.mock.calls[1][0]).toContain("https://cdn.sanity.io/images/7nvpldws/production/abc123-1600x900.jpg");
  const head = await handleRequest(new Request("https://circles.test/__share/devotional-image?slug=faith-and-hope&v=5", { method: "HEAD" }), imageEnv);
  expect(head.headers.get("content-type")).toBe("image/jpeg");
  expect(await head.text()).toBe("");
});
it("uses the JPEG fallback when a cover cannot be loaded", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).includes("/data/query/") ? Response.json({ result: reading }) : new Response("unavailable", { status: 503 })));
  const response = await handleRequest(new Request("https://circles.test/__share/devotional-image?slug=faith-and-hope&v=5"), imageEnv);
  expect(response.status).toBe(200);
  expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg);
  expect(new URL(imageEnv.ASSETS.fetch.mock.calls.at(-1)![0].url).pathname).toBe("/assets/circles-devotional-default.jpg");
});
it("does not serve the SPA as an image for missing or invalid readings", async () => {
  const upstream = vi.fn(async () => Response.json({ result: null }));
  vi.stubGlobal("fetch", upstream);
  const response = await handleRequest(new Request("https://circles.test/__share/devotional-image?slug=missing"), imageEnv);
  expect(response.status).toBe(404);
  const invalid = await handleRequest(new Request("https://circles.test/__share/devotional-image?slug=..%2Fprivate"), imageEnv);
  expect(invalid.status).toBe(404);
  expect(upstream).toHaveBeenCalledTimes(1);
});
it("returns a retryable error rather than caching a generic preview during CMS outages", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("unavailable", { status: 503 })));
  const response = await handleRequest(new Request("https://circles.test/devotionals/faith-and-hope?share=5"), imageEnv);
  expect(response.status).toBe(503);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("retry-after")).toBe("60");
});

it("serves today's short URL with the current reading's preview without redirecting", async () => {
  const upstream = vi.fn(async () => Response.json({ result: [reading] }));
  vi.stubGlobal("fetch", upstream);
  const response = await handleRequest(new Request("https://circles.test/devotion/today"), { ASSETS: { fetch: async () => new Response(shell) } });
  const html = new DOMParser().parseFromString(await response.text(), "text/html");
  expect(response.status).toBe(200);
  expect(response.headers.has("location")).toBe(false);
  expect(html.title).toContain('Faith & "Hope"');
  expect(html.querySelector('meta[property="og:description"]')?.getAttribute("content")).toBe('A faithful <response> to God.');
  expect(html.querySelector('meta[property="og:image"]')?.getAttribute("content")).toContain("slug=faith-and-hope");
  expect(html.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe("https://circles.test/devotion/today");
  expect(String(upstream.mock.calls[0])).toContain("date");
});

it("supports HEAD and retryable outages on today's short URL", async () => {
  const env = { ASSETS: { fetch: async () => new Response(shell) } };
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ result: [reading] })));
  const head = await handleRequest(new Request("https://circles.test/devotion/today", { method: "HEAD" }), env);
  expect(head.status).toBe(200);
  expect(await head.text()).toBe("");
  expect(head.headers.get("cache-control")).toBe("no-store");
  vi.stubGlobal("fetch", vi.fn(async () => new Response("unavailable", { status: 503 })));
  const unavailable = await handleRequest(new Request("https://circles.test/devotion/today"), env);
  expect(unavailable.status).toBe(503);
  expect(unavailable.headers.get("cache-control")).toBe("no-store");
});

it("bypasses old edge-cached HTML for the daily URL while keeping specific-reading caching", async () => {
  const match = vi.fn(async () => new Response("yesterday's cached preview"));
  const put = vi.fn();
  vi.stubGlobal("caches", { default: { match, put } });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ result: [reading] })));
  const waitUntil = vi.fn();
  const env = { ASSETS: { fetch: async () => new Response(shell) } };
  const today = await handleRequest(new Request("https://circles.test/devotion/today"), env, { waitUntil });
  expect(await today.text()).toContain("faith-and-hope");
  expect(today.headers.get("cache-control")).toBe("no-store");
  expect(match).not.toHaveBeenCalled();
  expect(put).not.toHaveBeenCalled();
  const specific = await handleRequest(new Request("https://circles.test/devotionals/faith-and-hope"), env);
  expect(await specific.text()).toBe("yesterday's cached preview");
  expect(match).toHaveBeenCalledTimes(1);
});

it.each(["/devotion/today?lang=tl", "/devotionals/pag-asa?lang=tl&share=5"])("keeps Tagalog selection in initial metadata and thumbnail queries for %s", async (path) => {
  const tagalog = { ...reading, language: "tl", slug: { current: "pag-asa" }, title: "Pag-asa", summary: "Magtiwala sa Diyos." };
  const upstream = vi.fn(async (_url: URL) => Response.json({ result: path.startsWith("/devotion/today") ? [tagalog] : tagalog }));
  vi.stubGlobal("fetch", upstream);
  const response = await handleRequest(new Request(`https://circles.test${path}`), { ASSETS: { fetch: async () => new Response(shell) } });
  const html = new DOMParser().parseFromString(await response.text(), "text/html");
  expect(html.title).toBe("Debosyon Ngayon: Pag-asa | Circles by ELGC");
  expect(new URL(html.querySelector('meta[property="og:url"]')!.getAttribute("content")!).searchParams.get("lang")).toBe("tl");
  expect(new URL(html.querySelector('link[rel="canonical"]')!.getAttribute("href")!).searchParams.get("lang")).toBe("tl");
  expect(new URL(html.querySelector('meta[property="og:image"]')!.getAttribute("content")!).searchParams.get("lang")).toBe("tl");
  expect(upstream.mock.calls[0][0].searchParams.get("$language")).toBe('"tl"');
});

it.each([false, true])("uses the category thumbnail when the devotional cover is missing or unavailable (%s)", async (hasCover) => {
  const result = { ...reading, coverImage: hasCover ? reading.coverImage : undefined,
    category: { coverImage: { asset: { _ref: "image-category-1200x630-jpg" }, alt: "Category artwork" } } };
  const upstream = vi.fn(async (url: URL | string) => String(url).includes("/data/query/")
    ? Response.json({ result }) : String(url).includes("category-1200x630.jpg")
      ? new Response(jpeg, { headers: { "content-type": "image/jpeg" } }) : new Response("Unavailable", { status: 503 }));
  vi.stubGlobal("fetch", upstream);
  const response = await handleRequest(new Request("https://circles.test/__share/devotional-image?slug=faith-and-hope&lang=en"), imageEnv);
  expect(response.status).toBe(200);
  expect(upstream.mock.calls.some(([url]) => String(url).includes("category-1200x630.jpg"))).toBe(true);
});
it("uses the Circles default when neither image exists", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ result: { ...reading, coverImage: undefined } })));
  await handleRequest(new Request("https://circles.test/__share/devotional-image?slug=faith-and-hope"), imageEnv);
  expect(new URL(imageEnv.ASSETS.fetch.mock.calls.at(-1)![0].url).pathname).toBe("/assets/circles-devotional-default.jpg");
});

it.each([["", "tl"], ["?lang=en", "en"]])("daily HTML defaults to Tagalog and honors explicit English (%s)", async (query, language) => {
  const upstream = vi.fn(async (url: URL) => Response.json({ result: [{ ...reading, language: JSON.parse(url.searchParams.get("$language")!) }] }));
  vi.stubGlobal("fetch", upstream);
  const response = await handleRequest(new Request(`https://circles.test/devotion/today${query}`), { ASSETS: { fetch: async () => new Response(shell) } });
  expect(response.status).toBe(200);
  expect(upstream.mock.calls[0][0].searchParams.get("$language")).toBe(JSON.stringify(language));
  const html = new DOMParser().parseFromString(await response.text(), "text/html");
  expect(html.title).toContain(language === "tl" ? "Debosyon Ngayon" : "Today’s Devotional");
});
