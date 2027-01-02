import { afterEach, expect, it, vi } from "vitest";
import { handleRequest } from "./index";
afterEach(() => vi.unstubAllGlobals());
it.each(["bible", "devotionals", "challenges", "members", "community", "community-settings", "moderation", "check-in"])("serves the %s app shell without querying a public organization", async (route) => {
  const upstream = vi.fn(); vi.stubGlobal("fetch", upstream);
  const response = await handleRequest(new Request(`https://circles.test/${route}`), {
    ASSETS: { fetch: async () => new Response("app shell") },
    SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "public-test-key",
  });
  expect(await response.text()).toBe("app shell");
  expect(upstream).not.toHaveBeenCalled();
});
