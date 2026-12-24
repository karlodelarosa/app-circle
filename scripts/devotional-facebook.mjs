import { pathToFileURL } from "node:url";

/** Calls the existing Worker; the CLI never receives the Facebook Page token. */
export async function run(args, env = process.env, send = fetch, output = console.log) {
  let action = "dry-run";
  let confirmPageId;
  let retryAttempt;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--publish") action = "publish";
    else if (args[i] === "--confirm-page") confirmPageId = args[++i];
    else if (args[i] === "--retry-confirmed-not-published") retryAttempt = args[++i];
    else throw new Error(`Unknown argument: ${args[i]}`);
  }
  if (action === "publish" && !/^\d{1,32}$/.test(confirmPageId || "")) throw new Error("Live publishing requires --confirm-page PAGE_ID. This creates a real Facebook post.");
  if (action === "dry-run" && (confirmPageId || retryAttempt)) throw new Error("Confirmation flags require --publish.");
  if (retryAttempt && !/^[a-f0-9-]{36}$/.test(retryAttempt)) throw new Error("Retry requires the attemptId from the dry run, after checking Facebook for an existing post.");
  if (!env.FACEBOOK_PUBLISH_URL) throw new Error("Set FACEBOOK_PUBLISH_URL to the deployed Worker origin (or local Wrangler origin).");
  const origin = new URL(env.FACEBOOK_PUBLISH_URL);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  if ((origin.protocol !== "https:" && !(origin.protocol === "http:" && local)) || origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) throw new Error("Use an HTTPS origin; HTTP is allowed only for local Wrangler.");
  const token = env.FACEBOOK_PUBLISHING_ADMIN_TOKEN;
  if (!token || token.length < 32 || token.length > 512) throw new Error("Set FACEBOOK_PUBLISHING_ADMIN_TOKEN (32–512 characters).");
  const response = await send(new URL("/api/devotional-facebook", origin).href, {
    method: "POST", redirect: "error",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ action, confirmPageId, retryAttempt }),
    signal: AbortSignal.timeout(45000),
  });
  const result = await response.json();
  output(JSON.stringify(result, null, 2));
  if (!response.ok || !["ready", "published", "already_published", "no_devotional", "multiple_devotionals", "missing_cover"].includes(result.status)) throw new Error(`Publishing returned ${result.status || response.status}. Inspect the result before retrying.`);
  return result;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv.slice(2)).catch(error => {
    // Network error details can contain credentials: only report our own validation
    // errors or a fixed message for unexpected transport/parse failures.
    const message = error instanceof Error && /^(Unknown argument:|Live publishing requires|Confirmation flags require|Retry requires|Set FACEBOOK_|Use an HTTPS|Publishing returned)/.test(error.message)
      ? error.message : "Publishing request failed. Check the dry run before retrying; no automatic retry was made.";
    console.error(message);
    process.exitCode = 1;
  });
}
