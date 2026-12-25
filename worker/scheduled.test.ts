import { afterEach, describe, expect, it, vi } from "vitest";
import { handleScheduled } from "./scheduled";
import { cleanupChallengeUploads } from "./challengeCleanup";
import { handleRequest } from "./index";
import { readFileSync } from "node:fs";

vi.mock("./challengeCleanup", () => ({ cleanupChallengeUploads: vi.fn(async () => 0) }));
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });
const event = { cron: "0 22 * * *", scheduledTime: Date.parse("2026-12-23T22:00:00Z") };
async function run(cron: string, enabled?: string) {
  const jobs: Promise<unknown>[] = [];
  const stub = { fetch: vi.fn(async (_request: Request) => Response.json({ status: "published" })) };
  handleScheduled({ ...event, cron }, { FACEBOOK_PAGE_ID: "12345", FACEBOOK_PUBLISHING_ENABLED: enabled, DEVOTIONAL_PUBLISHER: { idFromName: (name: string) => name, get: () => stub } }, { waitUntil: p => { jobs.push(p); } });
  await Promise.all(jobs);
  return stub;
}
describe("daily publishing schedule", () => {
  it("retains both the hourly cleanup and 22:00 UTC devotional trigger", () => {
    const config = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
    expect(config.triggers.crons).toEqual(["17 * * * *", "0 22 * * *"]);
    // Production activation was explicitly approved on December 24, 2026.
    expect(config.vars.FACEBOOK_PUBLISHING_ENABLED).toBe("true");
    expect(config.vars.FACEBOOK_COMMENT_ENABLED).toBe("true");
    expect(config.migrations.at(-1).new_sqlite_classes).toEqual(["DevotionalFacebookPublisher"]);
  });
  it("runs cleanup only for its existing trigger", async () => {
    const stub = await run("17 * * * *", "true");
    expect(cleanupChallengeUploads).toHaveBeenCalledOnce();
    expect(stub.fetch).not.toHaveBeenCalled();
  });
  it("does not invoke the publisher when automatic publishing is disabled", async () => {
    const stub = await run(event.cron);
    expect(stub.fetch).not.toHaveBeenCalled();
    expect(cleanupChallengeUploads).not.toHaveBeenCalled();
  });
  it("invokes the same publisher with the scheduled Manila date when enabled", async () => {
    const stub = await run(event.cron, "true");
    expect(await stub.fetch.mock.calls[0][0].json()).toEqual({ action: "automatic", expectedDate: "2026-12-24" });
    expect(cleanupChallengeUploads).not.toHaveBeenCalled();
  });
  it("routes admin requests before the SPA, denying unauthenticated access", async () => {
    const assets = { fetch: vi.fn(async () => new Response("SPA")) };
    const response = await handleRequest(new Request("https://circles.test/api/devotional-facebook", { method: "POST" }), { ASSETS: assets });
    expect(response.status).toBe(401);
    expect(assets.fetch).not.toHaveBeenCalled();
  });
});

it("marks a failed preview refresh as a failed scheduled run", async () => {
  const jobs: Promise<unknown>[] = [];
  handleScheduled(event, { FACEBOOK_PAGE_ID: "12345", FACEBOOK_PUBLISHING_ENABLED: "true", DEVOTIONAL_PUBLISHER: {
    idFromName: name => name,
    get: () => ({ fetch: async () => Response.json({ status: "preview_unavailable" }) }),
  } }, { waitUntil: job => jobs.push(job) });
  await expect(jobs[0]).rejects.toThrow("Devotional publishing: preview_unavailable");
});
