import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DevotionalFacebookPublisher, handleFacebookPublishing, type FacebookEnv, type PublicationRecord, type PublicationStorage } from "./facebookPublishing";
import { refreshFacebookPreview } from "./facebookPreview";
vi.mock("./facebookPreview", () => ({ refreshFacebookPreview: vi.fn(async () => ({ confirmed: true })) }));
import { devotionalShareMessage } from "../src/lib/devotionalShare";

const reading = { _id: "reading-1", title: "Worship Him", slug: { current: "worship-him" }, devotionalDate: "2026-12-24", summary: "  Read\n and reflect. ", mainScripture: { book: "JHN", chapter: 14, verseStart: 15, verseEnd: 17 } };
const env: FacebookEnv = { FACEBOOK_PAGE_ID: "12345", FACEBOOK_PAGE_ACCESS_TOKEN: "secret-page-token", FACEBOOK_PUBLISHING_ADMIN_TOKEN: "a".repeat(48) };

function storageFixture() {
  const rows = new Map<string, PublicationRecord>();
  let tail: Promise<unknown> = Promise.resolve();
  const storage: PublicationStorage = {
    get: async (key) => rows.get(key),
    put: async (key, value) => { rows.set(key, structuredClone(value)); },
    delete: async key => rows.delete(key),
    transaction: (callback) => {
      const result = tail.then(() => callback(storage));
      tail = result.catch(() => {});
      return result;
    },
  };
  return { rows, storage };
}
function setup(overrides: Partial<FacebookEnv> = {}, readings: unknown = [reading]) {
  const { rows, storage } = storageFixture();
  const config = { ...env, ...overrides };
  const publisher = new DevotionalFacebookPublisher({ storage }, config);
  const upstream = vi.fn(async (url: string | URL | Request) => String(url).includes("sanity.io")
    ? Response.json({ result: readings }) : Response.json({ id: "12345_67890" }));
  vi.stubGlobal("fetch", upstream);
  const invoke = async (action = "dry-run", extra = {}) => {
    const response = await publisher.fetch(new Request("https://publisher.internal/", { method: "POST", body: JSON.stringify({ action, ...extra }) }));
    return response.json();
  };
  return { rows, storage, config, publisher, upstream, invoke };
}
beforeEach(() => { vi.mocked(refreshFacebookPreview).mockReset().mockResolvedValue({ confirmed: true }); vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-23T22:00:00Z")); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Facebook devotional publishing", () => {
  it("dry runs the exact daily message and permanent devotion URL without Meta or writes", async () => {
    const { invoke, upstream, rows } = setup();
    const result = await invoke();
    expect(result).toMatchObject({ status: "ready", date: "2026-12-24", category: "foundations", link: "https://circles.elgchurch.com/devotionals/worship-him?lang=en&share=5" });
    expect(result.message).toBe(devotionalShareMessage(reading, result.link));
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(rows.size).toBe(0);
    expect(refreshFacebookPreview).not.toHaveBeenCalled();
    const url = new URL(String(upstream.mock.calls[0][0]));
    expect(url.searchParams.get("perspective")).toBe("published");
    expect(url.searchParams.get("$date")).toBe('"2026-12-24"');
    expect(url.searchParams.get("$categorySlug")).toBe('"foundations"');
    expect(url.searchParams.get("query")).toContain("devotionalDate == $date");
  });
  it("supports a configured category slug", async () => {
    const { invoke, upstream } = setup({ FACEBOOK_DEVOTIONAL_CATEGORY_SLUG: "prayer" });
    expect(await invoke()).toMatchObject({ category: "prayer" });
    expect(new URL(String(upstream.mock.calls[0][0])).searchParams.get("$categorySlug")).toBe('"prayer"');
  });
  it.each([[[], "no_devotional"], [[reading, { ...reading, _id: "two" }], "multiple_devotionals"]])("skips missing or ambiguous content", async (readings, status) => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { invoke, upstream, rows } = setup({}, readings);
    expect(await invoke("publish")).toMatchObject({ status });
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(rows.size).toBe(0);
    if (status === "multiple_devotionals") expect(warning).toHaveBeenCalled();
  });
  it("keeps automatic publishing disabled by default without CMS or Meta requests", async () => {
    const { invoke, upstream } = setup();
    expect(await invoke("automatic")).toMatchObject({ status: "disabled" });
    expect(upstream).not.toHaveBeenCalled();
  });
  it("publishes one link post and prevents repeats even after category or content changes", async () => {
    const { invoke, upstream, rows } = setup();
    expect(await invoke("publish")).toMatchObject({ status: "published", postId: "12345_67890" });
    expect(await invoke("publish")).toMatchObject({ status: "already_published", postId: "12345_67890" });
    const meta = upstream.mock.calls.filter(([url]) => String(url).includes("graph.facebook.com"));
    expect(meta).toHaveLength(1);
    const options = (upstream.mock.calls as unknown as [string, RequestInit][]).find(([url]) => String(url).includes("graph.facebook.com"))![1];
    expect(options.method).toBe("POST");
    expect(options.redirect).toBe("manual");
    expect(new Headers(options.headers).get("authorization")).toBe("Bearer secret-page-token");
    expect(JSON.parse(String(options.body))).toEqual({ message: devotionalShareMessage(reading, "https://circles.elgchurch.com/devotionals/worship-him?lang=en&share=5"), link: "https://circles.elgchurch.com/devotionals/worship-him?lang=en&share=5", published: true });
    expect(JSON.stringify([...rows.values()])).not.toContain("secret-page-token");
  });
  it("claims atomically across concurrent manual and automatic calls", async () => {
    const { invoke, upstream } = setup({ FACEBOOK_PUBLISHING_ENABLED: "true" });
    const results = await Promise.all([invoke("publish"), invoke("automatic")]);
    expect(results.filter(r => r.status === "published")).toHaveLength(1);
    expect(upstream.mock.calls.filter(([url]) => String(url).includes("graph.facebook.com"))).toHaveLength(1);
  });
  it.each(["timeout", "invalid-json", "missing-id", "server-error", "permission-error"])("blocks blind retries after %s", async (failure) => {
    const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { invoke, upstream } = setup();
    upstream.mockImplementation(async (url) => {
      if (String(url).includes("sanity.io")) return Response.json({ result: [reading] });
      if (failure === "timeout") throw new Error("token=secret-page-token");
      if (failure === "invalid-json") return new Response("invalid");
      if (failure === "missing-id") return Response.json({});
      return Response.json({ error: { code: 190, message: "token=secret-page-token" } }, { status: failure === "server-error" ? 503 : 400 });
    });
    expect(await invoke("publish")).toMatchObject({ status: "needs_review" });
    expect(await invoke("publish")).toMatchObject({ status: "needs_review" });
    expect(upstream.mock.calls.filter(([url]) => String(url).includes("graph.facebook.com"))).toHaveLength(1);
    expect(JSON.stringify(await invoke())).not.toContain("secret-page-token");
    expect(JSON.stringify(warnings.mock.calls)).not.toContain("secret-page-token");
  });
  it("supports an explicit checked retry tied to the previous attempt, never a published record", async () => {
    const { invoke, upstream } = setup();
    upstream.mockResolvedValueOnce(Response.json({ result: [reading] })).mockRejectedValueOnce(new Error("timeout"));
    const uncertain = await invoke("publish");
    expect(await invoke("publish", { retryAttempt: uncertain.attemptId })).toMatchObject({ status: "needs_review" });
    vi.setSystemTime(new Date("2026-12-23T22:05:01Z"));
    expect(await invoke("publish", { retryAttempt: "wrong" })).toMatchObject({ status: "needs_review" });
    expect(await invoke("publish", { retryAttempt: uncertain.attemptId })).toMatchObject({ status: "published" });
    expect(await invoke("publish", { retryAttempt: uncertain.attemptId })).toMatchObject({ status: "already_published" });
  });
  it("does not republish a pending claim after a final storage write fails", async () => {
    const { storage, rows } = storageFixture();
    const put = storage.put;
    let writes = 0;
    storage.put = async (key, value) => { if (++writes === 2) throw new Error("storage down"); await put(key, value); };
    const publisher = new DevotionalFacebookPublisher({ storage }, env);
    const upstream = vi.fn(async (url: string) => String(url).includes("sanity.io") ? Response.json({ result: [reading] }) : Response.json({ id: "12345_67890" }));
    vi.stubGlobal("fetch", upstream);
    const send = () => publisher.fetch(new Request("https://publisher.internal/", { method: "POST", body: JSON.stringify({ action: "publish" }) }));
    expect((await send()).status).toBe(503);
    expect([...rows.values()][0].status).toBe("pending");
    expect(await (await send()).json()).toMatchObject({ status: "needs_review" });
    expect(upstream).toHaveBeenCalledTimes(2);
  });
  it("skips a stale scheduled invocation instead of publishing the next day's reading", async () => {
    const { invoke, upstream } = setup({ FACEBOOK_PUBLISHING_ENABLED: "true" });
    expect(await invoke("automatic", { expectedDate: "2026-12-23" })).toMatchObject({ status: "stale_schedule" });
    expect(upstream).not.toHaveBeenCalled();
  });
  it("reports CMS failures for invalid content without claiming or publishing", async () => {
    const { invoke, upstream, rows } = setup({}, [{ ...reading, slug: null }]);
    expect(await invoke("publish")).toMatchObject({ status: "cms_error" });
    expect(rows.size).toBe(0);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
  it("uses the Manila calendar boundary rather than the UTC date", async () => {
    vi.setSystemTime(new Date("2026-12-24T16:00:00Z"));
    const { invoke, upstream } = setup({}, []);
    expect(await invoke()).toMatchObject({ date: "2026-12-25" });
    expect(new URL(String(upstream.mock.calls[0][0])).searchParams.get("$date")).toBe('"2026-12-25"');
  });
  it("does not claim on Sanity failures or missing credentials", async () => {
    const { invoke, upstream, rows } = setup();
    upstream.mockResolvedValue(new Response("unavailable", { status: 503 }));
    expect(await invoke("publish")).toMatchObject({ status: "cms_error" });
    expect(rows.size).toBe(0);
    const missing = setup({ FACEBOOK_PAGE_ACCESS_TOKEN: undefined });
    expect(await missing.invoke("publish")).toMatchObject({ status: "configuration_error" });
    expect(missing.rows.size).toBe(0);
  });
});

describe("reset of a confirmed deleted test post", () => {
  async function publishedFixture() {
    const setupResult = setup();
    const published = await setupResult.invoke("publish");
    const reset = { confirmDeleted: true, postId: published.postId, attemptId: published.attemptId };
    setupResult.upstream.mockImplementation(async url => String(url).includes("/me?") ? Response.json({ id: "12345" }) : Response.json({ error: { code: 100, error_subcode: 33 } }, { status: 400 }));
    return { ...setupResult, reset };
  }
  it("archives and clears only today's matching publication after verifying deletion", async () => {
    const { invoke, rows, reset } = await publishedFixture();
    rows.set("publication:2026-12-23", { ...rows.get("publication:2026-12-24")! });
    expect(await invoke("reset-deleted-post", reset)).toMatchObject({ status: "reset", date: "2026-12-24" });
    expect(rows.has("publication:2026-12-24")).toBe(false);
    expect(rows.has("publication:2026-12-23")).toBe(true);
    expect(rows.has(`deleted-test:2026-12-24:${reset.postId}`)).toBe(true);
  });
  it("refuses to reset a post that still exists", async () => {
    const { invoke, upstream, rows, reset } = await publishedFixture();
    upstream.mockResolvedValue(Response.json({ id: reset.postId }));
    expect(await invoke("reset-deleted-post", reset)).toMatchObject({ status: "deletion_not_verified" });
    expect(rows.has("publication:2026-12-24")).toBe(true);
  });
  it("refuses stale attempt IDs and refuses reset while automation is enabled", async () => {
    const { invoke, config, rows, reset } = await publishedFixture();
    expect(await invoke("reset-deleted-post", { ...reset, attemptId: "wrong" })).toMatchObject({ status: "reset_mismatch" });
    config.FACEBOOK_PUBLISHING_ENABLED = "true";
    expect(await invoke("reset-deleted-post", reset)).toMatchObject({ status: "reset_disabled" });
    expect(rows.has("publication:2026-12-24")).toBe(true);
  });
  it("keeps the claim on Meta authentication failures", async () => {
    const { invoke, upstream, rows, reset } = await publishedFixture();
    upstream.mockResolvedValue(Response.json({ error: { code: 190 } }, { status: 400 }));
    expect(await invoke("reset-deleted-post", reset)).toMatchObject({ status: "deletion_not_verified" });
    expect(rows.has("publication:2026-12-24")).toBe(true);
  });
  it("checks published posts when Meta denies direct access to a deleted object", async () => {
    const { invoke, upstream, reset } = await publishedFixture();
    upstream.mockImplementation(async url => String(url).includes("/me?") ? Response.json({ id: "12345" }) : String(url).includes("/published_posts?") ? Response.json({ data: [] }) : Response.json({ error: { code: 10 } }, { status: 400 }));
    expect(await invoke("reset-deleted-post", reset)).toMatchObject({ status: "reset" });
  });
  it("does not treat an incomplete published-post listing as proof of deletion", async () => {
    const { invoke, upstream, rows, reset } = await publishedFixture();
    upstream.mockImplementation(async url => String(url).includes("/me?") ? Response.json({ id: "12345" }) : String(url).includes("/published_posts?") ? Response.json({ data: [], paging: { next: "more" } }) : Response.json({ error: { code: 10 } }, { status: 400 }));
    expect(await invoke("reset-deleted-post", reset)).toMatchObject({ status: "deletion_not_verified" });
    expect(rows.has("publication:2026-12-24")).toBe(true);
  });
});

describe("one follow-up comment", () => {
  const social = { FACEBOOK_COMMENT_ENABLED: "true", FACEBOOK_INSTAGRAM_URL: "https://www.instagram.com/elgc.official/", FACEBOOK_TIKTOK_URL: "https://www.tiktok.com/@elgchurch" };
  const expected = "📖 Read the full devotional in Circles:\nhttps://circles.elgchurch.com/devotionals/worship-him?lang=en&share=5\n\nFollow ELGC:\nInstagram: https://www.instagram.com/elgc.official/\nTikTok: https://www.tiktok.com/@elgchurch";
  it("previews the comment without Meta requests or ledger writes", async () => {
    const { invoke, upstream, rows } = setup(social);
    expect(await invoke()).toMatchObject({ commentMessage: expected, commentEnabled: true });
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(rows.size).toBe(0);
  });
  it("publishes exactly one comment after the post and persists its ID", async () => {
    const { invoke, upstream, rows } = setup(social);
    upstream.mockImplementation(async url => String(url).includes("sanity.io") ? Response.json({ result: [reading] }) : Response.json({ id: String(url).endsWith("/comments") ? "67890_11111" : "12345_67890" }));
    expect(await invoke("publish")).toMatchObject({ status: "published", comment: { status: "commented", commentId: "67890_11111" } });
    expect(await invoke("publish")).toMatchObject({ status: "already_published" });
    const calls = (upstream.mock.calls as unknown as [string, RequestInit][]).filter(([url]) => String(url).endsWith("/comments"));
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe("https://graph.facebook.com/v27.0/12345_67890/comments");
    expect(JSON.parse(String(calls[0][1].body))).toEqual({ message: expected });
    expect(calls[0][1].redirect).toBe("manual");
    expect([...rows.values()][0].comment?.commentId).toBe("67890_11111");
  });
  it("keeps a successful post published when its comment fails, without retrying either", async () => {
    const { invoke, upstream } = setup(social);
    upstream.mockImplementation(async url => {
      if (String(url).includes("sanity.io")) return Response.json({ result: [reading] });
      if (String(url).endsWith("/comments")) throw new Error("secret-page-token");
      return Response.json({ id: "12345_67890" });
    });
    expect(await invoke("publish")).toMatchObject({ status: "published", comment: { status: "needs_review" } });
    expect(await invoke("publish")).toMatchObject({ status: "already_published", comment: { status: "needs_review" } });
    expect(upstream.mock.calls.filter(([url]) => String(url).endsWith("/comments"))).toHaveLength(1);
  });
  it("does not comment when the post fails", async () => {
    const { invoke, upstream } = setup(social);
    upstream.mockImplementation(async url => String(url).includes("sanity.io") ? Response.json({ result: [reading] }) : new Response(null, { status: 503 }));
    expect(await invoke("publish")).toMatchObject({ status: "needs_review" });
    expect(upstream.mock.calls.some(([url]) => String(url).endsWith("/comments"))).toBe(false);
  });
  it("keeps a pending comment claim if its final save fails", async () => {
    const { invoke, storage, rows, upstream } = setup(social);
    const save = storage.put;
    let writes = 0;
    storage.put = async (key, value) => { if (++writes === 4) throw new Error("storage unavailable"); await save(key, value); };
    expect(await invoke("publish")).toMatchObject({ status: "published", comment: { status: "needs_review" } });
    expect([...rows.values()][0]).toMatchObject({ status: "published", comment: { status: "pending" } });
    expect(await invoke("publish")).toMatchObject({ status: "already_published" });
    expect(upstream.mock.calls.filter(([url]) => String(url).endsWith("/comments"))).toHaveLength(1);
  });
  it("logs a permission failure separately without exposing upstream text", async () => {
    const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { invoke, upstream } = setup(social);
    upstream.mockImplementation(async url => String(url).includes("sanity.io") ? Response.json({ result: [reading] }) : String(url).endsWith("/comments") ? Response.json({ error: { code: 200, message: "secret-page-token" } }, { status: 403 }) : Response.json({ id: "12345_67890" }));
    expect(await invoke("publish")).toMatchObject({ status: "published", comment: { status: "needs_review", httpStatus: 403, metaCode: 200 } });
    expect(JSON.stringify(warnings.mock.calls)).not.toContain("secret-page-token");
  });
  it("prevents a second comment under concurrent publish calls", async () => {
    const { invoke, upstream } = setup(social);
    await Promise.all([invoke("publish"), invoke("publish")]);
    expect(upstream.mock.calls.filter(([url]) => String(url).endsWith("/comments"))).toHaveLength(1);
  });
  it("rejects wrong social domains before publishing when comments are enabled", async () => {
    const { invoke, upstream, rows } = setup({ ...social, FACEBOOK_TIKTOK_URL: "https://other.example/@elgchurch" });
    expect(await invoke("publish")).toMatchObject({ status: "configuration_error" });
    expect(upstream.mock.calls.some(([url]) => String(url).includes("graph.facebook.com"))).toBe(false);
    expect(rows.size).toBe(0);
  });
});

describe("manual publishing authorization", () => {
  it("limits the temporary maintenance credential to dry runs and validated resets", async () => {
    const stub = { fetch: vi.fn(async (_request: Request) => Response.json({ status: "reset" })) };
    const config = { ...env, FACEBOOK_RESET_ADMIN_TOKEN: "r".repeat(48), DEVOTIONAL_PUBLISHER: { idFromName: (name: string) => name, get: () => stub } };
    const send = (body: unknown) => handleFacebookPublishing(new Request("https://circles.test/api/devotional-facebook", { method: "POST", headers: { authorization: `Bearer ${config.FACEBOOK_RESET_ADMIN_TOKEN}` }, body: JSON.stringify(body) }), config);
    expect((await send({ action: "publish", confirmPageId: "12345" })).status).toBe(401);
    expect((await send({ action: "reset-deleted-post", confirmPageId: "12345", postId: "other_123" })).status).toBe(400);
    expect(stub.fetch).not.toHaveBeenCalled();
    expect((await send({ action: "reset-deleted-post", confirmPageId: "12345", postId: "12345_67890", attemptId: "8c847035-40df-4528-965f-e34988de167a", confirmDeleted: true })).status).toBe(200);
  });
  it("rejects missing/incorrect tokens before invoking storage or CMS", async () => {
    expect((await handleFacebookPublishing(new Request("https://circles.test/api/devotional-facebook", { method: "POST" }), env)).status).toBe(401);
    expect((await handleFacebookPublishing(new Request("https://circles.test/api/devotional-facebook", { method: "GET" }), env)).status).toBe(405);
    expect((await handleFacebookPublishing(new Request("https://circles.test/api/devotional-facebook", { method: "POST", headers: { authorization: `Bearer ${"b".repeat(48)}` } }), env)).status).toBe(401);
  });
  it("requires explicit matching Page confirmation and forbids automatic actions from HTTP", async () => {
    const stub = { fetch: vi.fn(async () => Response.json({ status: "published" })) };
    const config = { ...env, DEVOTIONAL_PUBLISHER: { idFromName: (name: string) => name, get: () => stub } };
    const send = (body: unknown) => handleFacebookPublishing(new Request("https://circles.test/api/devotional-facebook", { method: "POST", headers: { authorization: `Bearer ${env.FACEBOOK_PUBLISHING_ADMIN_TOKEN}` }, body: JSON.stringify(body) }), config);
    expect((await send({ action: "publish" })).status).toBe(400);
    expect((await send({ action: "publish", confirmPageId: "wrong" })).status).toBe(400);
    expect((await send({ action: "automatic" })).status).toBe(400);
    expect(stub.fetch).not.toHaveBeenCalled();
    expect((await send({ action: "publish", confirmPageId: "12345" })).status).toBe(200);
    expect((await send({ action: "dry-run" })).headers.get("cache-control")).toBe("no-store");
  });
  it("rejects malformed, null, and oversized authenticated input", async () => {
    const send = (body: string) => handleFacebookPublishing(new Request("https://circles.test/api/devotional-facebook", { method: "POST", headers: { authorization: `Bearer ${env.FACEBOOK_PUBLISHING_ADMIN_TOKEN}` }, body }), env);
    expect((await send("{")).status).toBe(400);
    expect((await send("null")).status).toBe(400);
    expect((await send("x".repeat(2049))).status).toBe(413);
  });
});

it.each(["publish", "automatic"])("still posts once (%s) when Facebook cannot refresh the preview, logging why", async (action) => {
  const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { invoke, upstream, rows } = setup({ FACEBOOK_PUBLISHING_ENABLED: "true" });
  vi.mocked(refreshFacebookPreview).mockResolvedValue({ confirmed: false, reason: "meta_error", httpStatus: 400, metaCode: 190 });
  expect(await invoke(action)).toMatchObject({ status: "published", postId: "12345_67890" });
  expect(refreshFacebookPreview).toHaveBeenCalledWith("secret-page-token", "v27.0", "https://circles.elgchurch.com/devotionals/worship-him?lang=en&share=5");
  expect(rows.get("publication:2026-12-24")?.status).toBe("published");
  expect(JSON.parse(String(warnings.mock.calls[0][0]))).toEqual({ event: "devotional_facebook_preview", status: "refresh_failed", date: "2026-12-24", reason: "meta_error", httpStatus: 400, metaCode: 190 });
  expect(await invoke(action)).toMatchObject({ status: "already_published" });
  expect(upstream.mock.calls.filter(([url]) => String(url).includes("graph.facebook.com"))).toHaveLength(1);
});
it("refreshes the real permanent-URL preview before the feed request, and never refreshes a duplicate", async () => {
  const actual = await vi.importActual<typeof import("./facebookPreview")>("./facebookPreview");
  vi.mocked(refreshFacebookPreview).mockImplementation(actual.refreshFacebookPreview);
  const { invoke, upstream } = setup();
  upstream.mockImplementation(async url => String(url).includes("sanity.io") ? Response.json({ result: [reading] })
    : new URL(String(url)).searchParams.get("scrape") === "true" ? Response.json({ success: true })
    : Response.json({ id: "12345_67890" }));
  expect(await invoke("publish")).toMatchObject({ status: "published" });
  const meta = (upstream.mock.calls as unknown as [URL | string, RequestInit][]).filter(([url]) => String(url).includes("graph.facebook.com"));
  expect(meta).toHaveLength(2);
  expect(new URL(String(meta[0][0])).searchParams.get("id")).toBe("https://circles.elgchurch.com/devotionals/worship-him?lang=en&share=5");
  expect(String(meta[1][0])).toContain("/12345/feed");
  expect(JSON.parse(String(meta[1][1].body))).toMatchObject({ link: "https://circles.elgchurch.com/devotionals/worship-him?lang=en&share=5" });
  expect(await invoke("publish")).toMatchObject({ status: "already_published" });
  expect(refreshFacebookPreview).toHaveBeenCalledTimes(1);
});

it("does not publish yesterday's caption when a refresh crosses Manila midnight", async () => {
  const { invoke, upstream, rows } = setup();
  vi.mocked(refreshFacebookPreview).mockImplementation(async () => {
    vi.setSystemTime(new Date("2026-12-24T16:00:01Z"));
    return { confirmed: false, reason: "timeout" };
  });
  expect(await invoke("publish")).toMatchObject({ status: "stale_schedule" });
  expect(upstream.mock.calls.filter(([url]) => String(url).includes("graph.facebook.com"))).toHaveLength(0);
  expect(rows.size).toBe(0);
});
