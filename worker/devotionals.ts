import { devotionalLibraryQuery } from "../src/sanity/libraryQueries";
import { DEVOTIONS_BY_CATEGORY_QUERY, DEVOTIONS_BY_DATE_QUERY, DEVOTION_BY_SLUG_QUERY, manilaDate } from "../src/sanity/queries";

export interface DevotionalEnv { SANITY_API_READ_TOKEN?: string }
const categoriesQuery = `*[_type == "devotionCategory"] | order(name asc) {
  _id, name, slug, description,
  "coverImage": coalesce(coverImageReference->{...image, alt, caption}, coverImage)
}`;

export async function handleDevotionals(request: Request, env: DevotionalEnv): Promise<Response> {
  const json = (body: unknown, status = 200) => Response.json(body, {
    status, headers: { "cache-control": status === 200 ? "public, max-age=60, s-maxage=60" : "no-store" },
  });
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
  const params = new URL(request.url).searchParams;
  const date = params.get("date") || manilaDate();
  const slug = params.get("slug");
  const category = params.get("category");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
      (slug && slug.length > 200) || (category && category.length > 200)) {
    return json({ error: "Choose a valid reading date or topic." }, 400);
  }
  async function query(groq: string, values: Record<string, string | number> = {}) {
    const url = new URL("https://7nvpldws.apicdn.sanity.io/v2026-12-22/data/query/production");
    url.searchParams.set("query", groq);
    url.searchParams.set("perspective", "published");
    for (const [key, value] of Object.entries(values)) url.searchParams.set(`$${key}`, JSON.stringify(value));
    const response = await fetch(url, {
      headers: env.SANITY_API_READ_TOKEN ? { Authorization: `Bearer ${env.SANITY_API_READ_TOKEN}` } : {},
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("CMS unavailable");
    const body = await response.json() as { result: unknown };
    return body.result;
  }
  try {
    if (slug) {
      const reading = await query(DEVOTION_BY_SLUG_QUERY, { slug });
      return json({ date, devotions: reading ? [reading] : [], categories: [] });
    }
    if (params.get("view") === "library") {
      const page = Number(params.get("page") || 1);
      const search = (params.get("q") || "").trim();
      if (!Number.isSafeInteger(page) || page < 1 || page > 10000 || search.length > 120)
        return json({ error: "Choose a valid page or search term." }, 400);
      const pageSize = 6;
      const [library, featured, categories] = await Promise.all([
        query(devotionalLibraryQuery(params.get("sort") === "oldest"), {
          date, categorySlug: category || "", search: search ? `*${search}*` : "",
          start: (page - 1) * pageSize, end: page * pageSize,
        }),
        query(DEVOTIONS_BY_DATE_QUERY, { date }),
        query(categoriesQuery),
      ]);
      const { items, total } = library as { items: unknown[]; total: number };
      return json({ date, devotions: items, featured, categories, total, page, pageSize });
    }
    const [devotions, categories] = await Promise.all([
      category ? query(DEVOTIONS_BY_CATEGORY_QUERY, { date, categorySlug: category }) : query(DEVOTIONS_BY_DATE_QUERY, { date }),
      query(categoriesQuery),
    ]);
    return json({ date, devotions, categories });
  } catch {
    return json({ error: "Devotionals could not be loaded. Please try again." }, 502);
  }
}
