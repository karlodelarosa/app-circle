/** Refresh the devotional URL's cached Open Graph tags before creating a link post.
 * https://developers.facebook.com/docs/graph-api/reference/url/#updating
 */
export async function refreshFacebookPreview(token: string, version: string, link: string): Promise<boolean> {
  const endpoint = new URL(`https://graph.facebook.com/${version}/`);
  endpoint.searchParams.set("id", link);
  endpoint.searchParams.set("scrape", "true");
  try {
    const response = await fetch(endpoint, {
      method: "POST", redirect: "manual",
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.json() as { success?: boolean; error?: unknown };
    return response.ok && body.success === true && !body.error;
  } catch { return false; }
}
