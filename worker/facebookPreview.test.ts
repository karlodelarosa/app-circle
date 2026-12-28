import { afterEach, expect, it, vi } from "vitest";
import { refreshFacebookPreview } from "./facebookPreview";

afterEach(() => vi.unstubAllGlobals());
const link = "https://circles.elgchurch.com/devotion/today";
it("refreshes Facebook's cached Open Graph preview for the exact short URL before sharing", async () => {
  const upstream = vi.fn(async (_url: URL, _options: RequestInit) => Response.json({ success: true }));
  vi.stubGlobal("fetch", upstream);
  expect(await refreshFacebookPreview("page-secret", "v27.0", link)).toEqual({ confirmed: true, httpStatus: 200 });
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
  [200, {}, { reason: "unconfirmed" }], [200, { success: false }, { reason: "unconfirmed" }],
  [200, { success: true, error: { code: 190 } }, { reason: "meta_error", metaCode: 190 }],
  [400, { error: { code: 190, message: "page-secret" } }, { reason: "meta_error", metaCode: 190 }],
  [503, { success: true }, { reason: "unconfirmed" }], [302, { success: true }, { reason: "unconfirmed" }],
])("reports an unconfirmed refresh (%s, %j)", async (status, body, expected) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(body, { status })));
  expect(await refreshFacebookPreview("page-secret", "v27.0", link)).toEqual({ confirmed: false, httpStatus: status, ...expected });
});
it("distinguishes timeouts, network failures and malformed replies without leaking upstream details", async () => {
  const upstream = vi.fn()
    .mockRejectedValueOnce(new DOMException("page-secret", "TimeoutError"))
    .mockRejectedValueOnce(new Error("page-secret"))
    .mockResolvedValueOnce(new Response("invalid"));
  vi.stubGlobal("fetch", upstream);
  const refresh = () => refreshFacebookPreview("page-secret", "v27.0", link);
  expect(await refresh()).toEqual({ confirmed: false, reason: "timeout" });
  expect(await refresh()).toEqual({ confirmed: false, reason: "request_failed" });
  expect(await refresh()).toEqual({ confirmed: false, reason: "invalid_response", httpStatus: 200 });
});
