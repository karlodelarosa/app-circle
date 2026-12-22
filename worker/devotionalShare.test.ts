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
    expect(document.title).toBe('Faith & "Hope" | Circles');
    expect(document.querySelector('meta[property="og:description"]')?.getAttribute("content")).toBe('A faithful <response> to God.');
    expect(document.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe("https://circles.test/devotionals/faith-and-hope?share=2");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://circles.test/devotionals/faith-and-hope");
    const image = document.querySelector('meta[property="og:image"]')?.getAttribute("content");
    expect(image).toContain("https://cdn.sanity.io/images/7nvpldws/production/abc123-1600x900.jpg");
    expect(image).toContain("w=1200");
    expect(image).toContain("h=630");
    expect(document.querySelector('meta[name="twitter:image"]')?.getAttribute("content")).toBe(image);
    expect(document.querySelectorAll('meta[name="description"]')).toHaveLength(1);
    expect(document.querySelector("response")).toBeNull();
    expect(response.headers.has("etag")).toBe(false);
  });
  it("supports legacy summaries and a fallback image when a cover is missing", async () => {
    const response = await request({ ...reading, summary: "An earlier plain-text summary.", coverImage: null });
    const html = new DOMParser().parseFromString(await response.text(), "text/html");
    expect(html.querySelector('meta[property="og:description"]')?.getAttribute("content")).toBe("An earlier plain-text summary.");
    expect(html.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe("https://circles.test/assets/devotional-table.webp");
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
