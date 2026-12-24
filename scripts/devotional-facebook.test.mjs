import { describe, expect, it, vi } from "vitest";
import { run } from "./devotional-facebook.mjs";

const env = { FACEBOOK_PUBLISH_URL: "https://circles.test", FACEBOOK_PUBLISHING_ADMIN_TOKEN: "a".repeat(48) };
describe("Facebook publishing CLI", () => {
  it("dry runs by default and authenticates without putting secrets in URLs", async () => {
    const send = vi.fn(async () => Response.json({ status: "ready", message: "Exact message" }));
    await run([], env, send, () => {});
    expect(send.mock.calls[0][0]).toBe("https://circles.test/api/devotional-facebook");
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ action: "dry-run" });
    expect(send.mock.calls[0][1].redirect).toBe("error");
  });
  it("reports a missing cover as a content skip without retrying", async () => {
    const send = vi.fn(async () => Response.json({ status: "missing_cover" }));
    await expect(run([], env, send, () => {})).resolves.toMatchObject({ status: "missing_cover" });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("requires an explicit page confirmation before sending a live request", async () => {
    const send = vi.fn(async () => Response.json({ status: "published" }));
    await expect(run(["--publish"], env, send, () => {})).rejects.toThrow("--confirm-page");
    expect(send).not.toHaveBeenCalled();
    await run(["--publish", "--confirm-page", "12345"], env, send, () => {});
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({ action: "publish", confirmPageId: "12345" });
  });
  it("rejects insecure remote URLs, unknown arguments, and server failures", async () => {
    const send = vi.fn(async () => Response.json({ status: "needs_review" }));
    await expect(run([], { ...env, FACEBOOK_PUBLISH_URL: "http://circles.test" }, send, () => {})).rejects.toThrow("HTTPS");
    await expect(run(["--force"], env, send, () => {})).rejects.toThrow("Unknown");
    expect(send).not.toHaveBeenCalled();
    await expect(run(["--publish", "--confirm-page", "12345"], env, send, () => {})).rejects.toThrow("needs_review");
  });
});
