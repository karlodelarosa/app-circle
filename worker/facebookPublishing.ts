import { devotionalShareMessage, devotionalShareUrl } from "../src/lib/devotionalShare";
import { DEVOTIONS_BY_DATE_QUERY, manilaDate } from "../src/sanity/queries";
import { devotionalImageUrl, type Devotional } from "../src/services/devotionals";
import { querySanity, type SanityEnv } from "./sanity";
import { devotionalCommentMessage, publishFollowupComment, type FollowupComment } from "./facebookComment";

export const FACEBOOK_PUBLISHING_ROUTE = "/api/devotional-facebook";
export const FACEBOOK_PUBLISHING_CRON = "0 22 * * *"; // 06:00 Asia/Manila, UTC+8 year-round.

export interface PublicationRecord {
  status: "pending" | "published" | "needs_review";
  attemptId: string;
  devotionalId: string;
  category: string;
  attemptedAt: string;
  postId?: string;
  photoId?: string;
  httpStatus?: number;
  metaCode?: number;
  comment?: FollowupComment;
}
// The KV methods below use the SQLite backend selected by new_sqlite_classes.
// This is NOT a Workers KV namespace or a legacy KV-backed Durable Object.
export interface PublicationStorage {
  get(key: string): Promise<PublicationRecord | undefined>;
  put(key: string, value: PublicationRecord): Promise<void>;
  delete(key: string): Promise<boolean>;
  transaction<T>(callback: (storage: PublicationStorage) => Promise<T>): Promise<T>;
}
interface PublisherNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}
export interface FacebookEnv extends SanityEnv {
  DEVOTIONAL_PUBLISHER?: PublisherNamespace;
  FACEBOOK_PAGE_ID?: string;
  FACEBOOK_PAGE_ACCESS_TOKEN?: string;
  FACEBOOK_GRAPH_API_VERSION?: string;
  FACEBOOK_DEVOTIONAL_CATEGORY_SLUG?: string;
  FACEBOOK_PUBLISH_ORIGIN?: string;
  FACEBOOK_PUBLISHING_ENABLED?: string;
  FACEBOOK_PUBLISHING_ADMIN_TOKEN?: string;
  FACEBOOK_RESET_ADMIN_TOKEN?: string;
  FACEBOOK_COMMENT_ENABLED?: string;
  FACEBOOK_INSTAGRAM_URL?: string;
  FACEBOOK_TIKTOK_URL?: string;
}
type Action = "dry-run" | "publish" | "automatic" | "reset-deleted-post";
interface PublishInput { action: Action; retryAttempt?: string; expectedDate?: string; confirmDeleted?: boolean; postId?: string; attemptId?: string }

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
function logResult<T extends { status: string }>(result: T): T {
  // Never log captions, credentials, request bodies, or raw upstream errors.
  const safe = result as T & { date?: string; category?: string; postId?: string; attemptId?: string; httpStatus?: number; metaCode?: number };
  const log = result.status === "multiple_devotionals" || result.status === "needs_review" ? console.warn : console.info;
  log(JSON.stringify({ event: "devotional_facebook", status: safe.status, date: safe.date, category: safe.category, postId: safe.postId, attemptId: safe.attemptId, httpStatus: safe.httpStatus, metaCode: safe.metaCode }));
  return result;
}
function configuration(env: FacebookEnv) {
  const pageId = env.FACEBOOK_PAGE_ID || "";
  const category = env.FACEBOOK_DEVOTIONAL_CATEGORY_SLUG ?? "worship";
  const version = env.FACEBOOK_GRAPH_API_VERSION ?? "v27.0";
  const origin = new URL(env.FACEBOOK_PUBLISH_ORIGIN ?? "https://circles.elgchurch.com");
  if (!/^\d{1,32}$/.test(pageId) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category) || category.length > 100 || !/^v\d{1,3}\.0$/.test(version) ||
      origin.protocol !== "https:" || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
    throw new Error("Invalid publishing configuration");
  }
  return { pageId, category, version, origin: origin.origin };
}
function recordResult(record: PublicationRecord) {
  return { status: record.status === "published" ? "already_published" : "needs_review", attemptId: record.attemptId, postId: record.postId, photoId: record.photoId, httpStatus: record.httpStatus, metaCode: record.metaCode, comment: record.comment };
}

function checkedRetry(input: PublishInput, record: PublicationRecord) {
  // Allow the original bounded request to finish before accepting an operator's
  // explicit reconciliation. The attempt ID also makes concurrent retries atomic.
  return input.action === "publish" && record.status !== "published" && input.retryAttempt === record.attemptId &&
    Date.now() - Date.parse(record.attemptedAt) >= 5 * 60 * 1000;
}

/** One object per Page, one permanent claim per Manila date, regardless of category edits. */
export class DevotionalFacebookPublisher {
  constructor(private readonly state: { storage: PublicationStorage }, private readonly env: FacebookEnv) {}

  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") return json({ status: "method_not_allowed" }, 405);
    const input = await request.json() as PublishInput;
    if (!["dry-run", "publish", "automatic", "reset-deleted-post"].includes(input.action)) return json({ status: "invalid_action" }, 400);
    try { return json(await this.run(input)); }
    catch {
      // If an attempt's final write fails, its durable pending claim remains blocking.
      return json(logResult({ status: "storage_error" }), 503);
    }
  }

  private async run(input: PublishInput) {
    const date = manilaDate();
    const finish = <T extends { status: string }>(result: T) => logResult({ date, ...result });
    if (input.action === "automatic" && this.env.FACEBOOK_PUBLISHING_ENABLED !== "true") return finish({ status: "disabled" });
    if (input.expectedDate && input.expectedDate !== date) return finish({ status: "stale_schedule" });
    let config: ReturnType<typeof configuration>;
    try { config = configuration(this.env); }
    catch { return finish({ status: "configuration_error" }); }
    const { pageId, category, version, origin } = config;
    const key = `publication:${date}`;
    const previous = await this.state.storage.get(key);
    if (input.action === "reset-deleted-post") {
      if (this.env.FACEBOOK_PUBLISHING_ENABLED === "true" || this.env.FACEBOOK_COMMENT_ENABLED === "true") return finish({ status: "reset_disabled" });
      if (!previous || previous.status !== "published" || !previous.postId || previous.postId !== input.postId || previous.attemptId !== input.attemptId || input.confirmDeleted !== true) return finish({ status: "reset_mismatch" });
      try {
        const options = { headers: { authorization: `Bearer ${this.env.FACEBOOK_PAGE_ACCESS_TOKEN}` }, redirect: "manual" as const, signal: AbortSignal.timeout(10000) };
        const pageResponse = await fetch(`https://graph.facebook.com/${version}/me?fields=id`, options);
        const page = await pageResponse.json() as { id?: string; error?: { code?: number; error_subcode?: number } };
        if (!pageResponse.ok || page.id !== pageId) return finish({ status: "deletion_not_verified", verificationStage: "page_identity", httpStatus: pageResponse.status, metaCode: page.error?.code, metaSubcode: page.error?.error_subcode });
        const postResponse = await fetch(`https://graph.facebook.com/${version}/${previous.postId}?fields=id`, { ...options, signal: AbortSignal.timeout(10000) });
        const post = await postResponse.json() as { error?: { code?: number; error_subcode?: number } };
        // Combine the operator's explicit deletion confirmation with Meta's
        // missing-object response, using a verified token for the correct Page.
        if (postResponse.status !== 400 || post.error?.code !== 100 || post.error.error_subcode !== 33) {
          if (postResponse.status !== 400 || post.error?.code !== 10) return finish({ status: "deletion_not_verified", verificationStage: "missing_post", httpStatus: postResponse.status, metaCode: post.error?.code, metaSubcode: post.error?.error_subcode });
          // Meta may deny direct access to a removed post. Verify absence from
          // a complete listing covering its creation instead of assuming deletion.
          const since = Math.floor(Date.parse(previous.attemptedAt) / 1000) - 60;
          const listingResponse = await fetch(`https://graph.facebook.com/${version}/${pageId}/published_posts?fields=id&limit=100&since=${since}`, { ...options, signal: AbortSignal.timeout(10000) });
          const listing = await listingResponse.json() as { data?: { id: string }[]; paging?: { next?: string }; error?: { code?: number } };
          if (!listingResponse.ok || !Array.isArray(listing.data) || listing.paging?.next || listing.data.some(item => item.id === previous.postId)) return finish({ status: "deletion_not_verified", verificationStage: "published_posts", httpStatus: listingResponse.status, metaCode: listing.error?.code });
        }
      } catch { return finish({ status: "deletion_not_verified" }); }
      const reset = await this.state.storage.transaction(async storage => {
        const current = await storage.get(key);
        if (current?.postId !== input.postId || current?.attemptId !== input.attemptId || current?.status !== "published") return false;
        await storage.put(`deleted-test:${date}:${current.postId}`, current);
        await storage.delete(key);
        return true;
      });
      return finish({ status: reset ? "reset" : "reset_mismatch", postId: input.postId });
    }
    if (previous && input.action !== "dry-run" && !checkedRetry(input, previous)) {
      return finish({ category, ...recordResult(previous) });
    }
    if (input.action !== "dry-run" && !this.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim()) return finish({ category, status: "configuration_error" });

    let readings: Devotional[];
    try {
      // Reuse the exact-date query, filter its resolved category, return at most two
      // matches to detect ambiguity, retaining the resolved cover metadata only.
      readings = await querySanity<Devotional[]>(this.env,
        `${DEVOTIONS_BY_DATE_QUERY}[category.slug.current == $categorySlug][0...2]{_id,title,slug,devotionalDate,summary,mainScripture,coverImage}`,
        { date, categorySlug: category });
      if (!Array.isArray(readings) || readings.some(r => !r || r.devotionalDate !== date || typeof r._id !== "string" || !r._id || typeof r.title !== "string" || !r.title || typeof r.slug?.current !== "string" || !/^[A-Za-z0-9-]{1,200}$/.test(r.slug.current))) throw new Error("Invalid CMS response");
    } catch { return finish({ category, status: "cms_error" }); }
    if (!readings.length) return finish({ category, status: "no_devotional" });
    if (readings.length > 1) return finish({ category, status: "multiple_devotionals" });
    const reading = readings[0];
    const link = devotionalShareUrl(reading.slug.current, origin);
    // Use the same resolved cover and URL builder as the reader. Explicit JPEG
    // keeps Meta's remote fetch independent of Accept-based format negotiation.
    const coverUrl = devotionalImageUrl(reading.coverImage);
    if (!coverUrl) return finish({ category, status: "missing_cover" });
    const photo = new URL(coverUrl);
    if (photo.protocol !== "https:" || photo.hostname !== "cdn.sanity.io" || !photo.pathname.startsWith("/images/7nvpldws/production/")) return finish({ category, status: "missing_cover" });
    photo.searchParams.delete("auto");
    photo.searchParams.set("fm", "jpg");
    const photoUrl = photo.href;
    const altText = typeof reading.coverImage?.alt === "string" ? reading.coverImage.alt : reading.title;
    let message: string;
    try { message = devotionalShareMessage(reading, link); }
    catch { return finish({ category, status: "cms_error" }); }
    let commentMessage: string | undefined;
    try { commentMessage = devotionalCommentMessage(this.env, link); }
    catch { return finish({ category, status: "configuration_error" }); }
    if (input.action === "dry-run") return finish({ category, status: previous ? recordResult(previous).status : "ready", pageId, devotionalId: reading._id, postType: "photo", photoUrl, message, link, commentMessage, commentEnabled: this.env.FACEBOOK_COMMENT_ENABLED === "true", publication: previous });

    const record: PublicationRecord = { status: "pending", attemptId: crypto.randomUUID(), devotionalId: reading._id, category, attemptedAt: new Date().toISOString() };
    const claimed = await this.state.storage.transaction(async storage => {
      const existing = await storage.get(key);
      if (existing && !checkedRetry(input, existing)) return existing;
      await storage.put(key, record); // Persist before any external side effect.
      return undefined;
    });
    if (claimed) return finish({ category, ...recordResult(claimed) });
    try {
      const response = await fetch(`https://graph.facebook.com/${version}/${pageId}/photos`, {
        method: "POST", redirect: "manual", // Never forward credentials on redirects.
        headers: { authorization: `Bearer ${this.env.FACEBOOK_PAGE_ACCESS_TOKEN}`, "content-type": "application/json" },
        body: JSON.stringify({ caption: message, url: photoUrl, published: true, alt_text_custom: altText }),
        signal: AbortSignal.timeout(15000),
      });
      record.httpStatus = response.status;
      const body = await response.json() as { id?: unknown; post_id?: unknown; error?: { code?: unknown } };
      if (typeof body.error?.code === "number") record.metaCode = body.error.code;
      if (typeof body.id === "string" && /^\d+$/.test(body.id)) record.photoId = body.id;
      // A photo ID is not a post ID: require the confirmed Page post before
      // commenting. An incomplete response blocks blind retries as before.
      if (response.ok && !body.error && record.photoId && typeof body.post_id === "string" &&
          /^\d+_\d+$/.test(body.post_id) && body.post_id.startsWith(`${pageId}_`)) {
        record.status = "published";
        record.postId = body.post_id;
      } else record.status = "needs_review";
    } catch { record.status = "needs_review"; }
    // A crash or CPU limit before this write leaves 'pending'; it is never auto-retried.
    await this.state.storage.put(key, record);
    const comment = record.status === "published" && this.env.FACEBOOK_COMMENT_ENABLED === "true" && commentMessage
      ? await publishFollowupComment(this.state.storage, key, this.env, version, commentMessage) : undefined;
    return finish({ category, status: record.status, postId: record.postId, photoId: record.photoId, attemptId: record.attemptId, httpStatus: record.httpStatus, metaCode: record.metaCode, comment });
  }
}

export async function invokeFacebookPublisher(env: FacebookEnv, input: PublishInput): Promise<Response> {
  if (!env.DEVOTIONAL_PUBLISHER || !/^\d{1,32}$/.test(env.FACEBOOK_PAGE_ID || "")) return json(logResult({ status: "configuration_error" }), 503);
  const id = env.DEVOTIONAL_PUBLISHER.idFromName(`facebook-page:${env.FACEBOOK_PAGE_ID}`);
  return env.DEVOTIONAL_PUBLISHER.get(id).fetch(new Request("https://publisher.internal/", { method: "POST", body: JSON.stringify(input) }));
}

function authorized(request: Request, token: string | undefined) {
  if (!token || token.length < 32 || token.length > 512) return false;
  const actual = request.headers.get("authorization") || "";
  const expected = `Bearer ${token}`;
  if (actual.length !== expected.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return difference === 0;
}

export async function handleFacebookPublishing(request: Request, env: FacebookEnv): Promise<Response> {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST", "cache-control": "no-store" } });
  const admin = authorized(request, env.FACEBOOK_PUBLISHING_ADMIN_TOKEN);
  const resetAdmin = authorized(request, env.FACEBOOK_RESET_ADMIN_TOKEN);
  if (!admin && !resetAdmin) return json({ status: "unauthorized" }, 401);
  try {
    // Bound input before parsing; body is never forwarded or logged wholesale.
    const reader = request.body?.getReader();
    if (!reader) return json({ status: "invalid_request" }, 400);
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2048) { await reader.cancel(); return json({ status: "invalid_request" }, 413); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const body = JSON.parse(new TextDecoder().decode(bytes)) as { action?: unknown; confirmPageId?: unknown; retryAttempt?: unknown; postId?: unknown; attemptId?: unknown; confirmDeleted?: unknown };
    if (!body || !["dry-run", "publish", "reset-deleted-post"].includes(String(body.action)) ||
        ((body.action === "publish" || body.action === "reset-deleted-post") && body.confirmPageId !== env.FACEBOOK_PAGE_ID) ||
        (body.action === "reset-deleted-post" && (body.confirmDeleted !== true || typeof body.postId !== "string" || !body.postId.startsWith(`${env.FACEBOOK_PAGE_ID}_`) || !/^\d+_\d+$/.test(body.postId) || typeof body.attemptId !== "string" || !/^[a-f0-9-]{36}$/.test(body.attemptId))) ||
        (body.retryAttempt !== undefined && (body.action !== "publish" || typeof body.retryAttempt !== "string" || !/^[a-f0-9-]{36}$/.test(body.retryAttempt)))) {
      return json({ status: "invalid_request" }, 400);
    }
    if (!admin && body.action === "publish") return json({ status: "unauthorized" }, 401);
    const response = await invokeFacebookPublisher(env, { action: body.action as Action, retryAttempt: body.retryAttempt as string | undefined, postId: body.postId as string | undefined, attemptId: body.attemptId as string | undefined, confirmDeleted: body.confirmDeleted === true });
    const headers = new Headers(response.headers);
    headers.set("cache-control", "no-store");
    return new Response(response.body, { status: response.status, headers });
  } catch (error) {
    if (error instanceof SyntaxError) return json({ status: "invalid_request" }, 400);
    return json(logResult({ status: "publishing_unavailable" }), 503);
  }
}
