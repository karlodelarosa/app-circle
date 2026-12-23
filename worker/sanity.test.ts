import { afterEach, expect, it, vi } from "vitest";
import { querySanity } from "./sanity";

afterEach(() => vi.unstubAllGlobals());

it("fetches published content on the pinned Workers runtime without unsupported redirect mode", async () => {
  vi.stubGlobal("fetch", vi.fn(async (_url: URL, init: RequestInit) => {
    // workerd at compatibility_date 2026-10-21 rejects this before any I/O.
    if (init.redirect === "error") throw new TypeError("Invalid redirect value");
    expect(init.redirect).toBe("manual");
    return Response.json({ result: [{ _id: "published-reading" }] });
  }));
  expect(await querySanity({}, "*[_type == 'devotion']")).toEqual([{ _id: "published-reading" }]);
});

it("rejects redirects without following them or forwarding the Sanity credential", async () => {
  const upstream = vi.fn(async (_url: URL, init: RequestInit) => {
    expect(init.redirect).toBe("manual");
    return new Response(null, { status: 302, headers: { location: "https://other.example/" } });
  });
  vi.stubGlobal("fetch", upstream);
  await expect(querySanity({ SANITY_API_READ_TOKEN: "fixture-secret" }, "*")).rejects.toThrow("CMS unavailable");
  expect(upstream).toHaveBeenCalledOnce();
});
