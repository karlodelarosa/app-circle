export interface SanityEnv { SANITY_API_READ_TOKEN?: string }

/** Published content only; credentials and upstream errors never reach the browser. */
export async function querySanity<T = unknown>(env: SanityEnv, groq: string, values: Record<string, string | number> = {}): Promise<T> {
  const url = new URL("https://7nvpldws.apicdn.sanity.io/v2026-12-22/data/query/production");
  url.searchParams.set("query", groq);
  url.searchParams.set("perspective", "published");
  for (const [key, value] of Object.entries(values)) url.searchParams.set(`$${key}`, JSON.stringify(value));
  const response = await fetch(url, {
    headers: env.SANITY_API_READ_TOKEN ? { Authorization: `Bearer ${env.SANITY_API_READ_TOKEN}` } : {},
    signal: AbortSignal.timeout(10000),
    // Supported by the pinned Workers compatibility date; reject 3xx below.
    redirect: "manual",
  });
  if (!response.ok) throw new Error("CMS unavailable");
  const body = await response.json() as { result: T };
  return body.result;
}
