import { afterEach, expect, it, vi } from "vitest";
import { refreshFacebookPreview } from "./facebookPreview";

afterEach(() => vi.unstubAllGlobals());
const link = "https://circles.elgchurch.com/devotion/today";
it("refreshes Facebook's cached Open Graph preview for the exact short URL before sharing", async () => {
  const upstream = vi.fn(async (_url: URL, _options: RequestInit) => Response.json({ success: true }));
  vi.stubGlobal("fetch", upstream);
  expect(await refreshFacebookPreview("page-secret", "v27.0", link)).toBe(true);
  const [url, options] = upstream.mock.calls[0];
  expect(url.origin).toBe("https://graph.facebook.com");
  expect(url.pathname).toBe("/v27.0/");
  expect(url.searchParams.get("id")).toBe(link);
  expect(url.searchParams.get("scrape")).toBe("true");
  expect(url.href).not.toContain("page-secret");
  expect(options.method).toBe("POST");
  expect(options.redirect).toBe("manual");
  expect(new Headers(options.headers).get("authorization")).toBe("Bearer page-secret");
  expect(options.signal).toBeInstanceOf(AbortSignal);
});
it.each([
  [200, {}], [200, { success: false }], [200, { success: true, error: { code: 190 } }],
  [400, { error: { code: 190 } }], [503, { success: true }], [302, { success: true }],
])("rejects an unconfirmed refresh (%s, %j)", async (status, body) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));
  expect(await refreshFacebookPreview("page-secret", "v27.0", link)).toBe(false);
});
it("handles network failures and malformed replies without leaking upstream details", async () => {
  const upstream = vi.fn().mockRejectedValueOnce(new Error("page-secret")).mockResolvedValueOnce(new Response("invalid"));
  vi.stubGlobal("fetch", upstream);
  expect(await refreshFacebookPreview("page-secret", "v27.0", link)).toBe(false);
  expect(await refreshFacebookPreview("page-secret", "v27.0", link)).toBe(false);
});
