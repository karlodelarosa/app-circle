import type { FacebookEnv, PublicationRecord, PublicationStorage } from "./facebookPublishing";

export interface FollowupComment {
  status: "pending" | "commented" | "needs_review";
  attemptedAt: string;
  commentId?: string;
  httpStatus?: number;
  metaCode?: number;
}

export function devotionalCommentMessage(env: FacebookEnv, link: string): string | undefined {
  if (!env.FACEBOOK_INSTAGRAM_URL && !env.FACEBOOK_TIKTOK_URL && env.FACEBOOK_COMMENT_ENABLED !== "true") return undefined;
  const instagram = new URL(env.FACEBOOK_INSTAGRAM_URL || "");
  const tiktok = new URL(env.FACEBOOK_TIKTOK_URL || "");
  for (const [url, hosts] of [[instagram, ["instagram.com", "www.instagram.com"]], [tiktok, ["tiktok.com", "www.tiktok.com"]]] as const) {
    if (url.protocol !== "https:" || !(hosts as readonly string[]).includes(url.hostname) || url.username || url.password || url.port || url.search || url.hash || url.pathname === "/") throw new Error("Invalid social profile URL");
  }
  return `📖 Read the full devotional in Circles:\n${link}\n\nFollow ELGC:\nInstagram: ${instagram.href}\nTikTok: ${tiktok.href}`;
}

/** A comment is independent of post success; never retry an uncertain comment. */
export async function publishFollowupComment(storage: PublicationStorage, key: string, env: FacebookEnv, version: string, message: string): Promise<FollowupComment> {
  const pending: FollowupComment = { status: "pending", attemptedAt: new Date().toISOString() };
  let publication: PublicationRecord | undefined;
  let result: FollowupComment = pending;
  try {
    const existing = await storage.transaction(async transaction => {
      const current = await transaction.get(key);
      if (!current || current.status !== "published" || !current.postId) throw new Error("Post not published");
      publication = current;
      if (current.comment) return current.comment;
      await transaction.put(key, { ...current, comment: pending });
      return undefined;
    });
    if (existing) return existing;
    try {
      const response = await fetch(`https://graph.facebook.com/${version}/${publication!.postId}/comments`, {
        method: "POST", redirect: "manual",
        headers: { authorization: `Bearer ${env.FACEBOOK_PAGE_ACCESS_TOKEN}`, "content-type": "application/json" },
        body: JSON.stringify({ message }), signal: AbortSignal.timeout(10000),
      });
      result = { ...pending, status: "needs_review", httpStatus: response.status };
      const body = await response.json() as { id?: unknown; error?: { code?: unknown } };
      if (typeof body.error?.code === "number") result.metaCode = body.error.code;
      if (response.ok && !body.error && typeof body.id === "string" && /^\d+(?:_\d+)?$/.test(body.id)) result = { ...result, status: "commented", commentId: body.id };
    } catch { result = { ...result, status: "needs_review" }; }
    await storage.put(key, { ...publication!, comment: result });
  } catch {
    // A failed final save leaves the durable pending claim blocking duplicates.
    result = { ...result, status: "needs_review" };
  }
  const log = result.status === "commented" ? console.info : console.warn;
  log(JSON.stringify({ event: "devotional_facebook_comment", postId: publication?.postId, ...result }));
  return result;
}
