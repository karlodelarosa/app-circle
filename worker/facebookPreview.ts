export interface PreviewRefresh {
  confirmed: boolean;
  reason?: "timeout" | "request_failed" | "invalid_response" | "meta_error" | "unconfirmed";
  httpStatus?: number;
  metaCode?: number;
}

/** Refresh the devotional URL's cached Open Graph tags before creating a link post.
 * Best effort: never throws. Reports only safe codes, never upstream text.
 * https://developers.facebook.com/docs/graph-api/reference/url/#updating
 */
export async function refreshFacebookPreview(token: string, version: string, link: string): Promise<PreviewRefresh> {
  const endpoint = new URL(`https://graph.facebook.com/${version}/`);
  endpoint.searchParams.set("id", link);
  endpoint.searchParams.set("scrape", "true");
  let httpStatus: number | undefined;
  try {
    const response = await fetch(endpoint, {
      method: "POST", redirect: "manual",
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    httpStatus = response.status;
    const body = await response.json() as { success?: boolean; error?: { code?: unknown } };
    if (body.error) return { confirmed: false, reason: "meta_error", httpStatus, metaCode: typeof body.error.code === "number" ? body.error.code : undefined };
    if (response.ok && body.success === true) return { confirmed: true, httpStatus };
    return { confirmed: false, reason: "unconfirmed", httpStatus };
  } catch (error) {
    const timedOut = (error as { name?: unknown } | null)?.name === "TimeoutError";
    return { confirmed: false, reason: timedOut ? "timeout" : httpStatus === undefined ? "request_failed" : "invalid_response", httpStatus };
  }
}
