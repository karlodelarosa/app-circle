import type { Devotional } from "../src/services/devotionals";
import { devotionalLibraryQuery } from "../src/sanity/libraryQueries";
import { DAILY_DEVOTIONS_QUERY, DEFAULT_DAILY_DEVOTIONAL_CATEGORY, DEVOTIONS_BY_CATEGORY_QUERY, DEVOTIONS_BY_DATE_QUERY, DEVOTION_BY_SLUG_QUERY, manilaDate } from "../src/sanity/queries";
import { querySanity } from "./sanity";

export interface DevotionalEnv { SANITY_API_READ_TOKEN?: string; FACEBOOK_DEVOTIONAL_CATEGORY_SLUG?: string }
const categoriesQuery = `*[_type == "devotionCategory"] | order(name asc) {
  _id, name, slug, description,
  "coverImage": coalesce(coverImageReference->{...image, alt, caption}, coverImage)
}`;

export async function handleDevotionals(request: Request, env: DevotionalEnv): Promise<Response> {
  const json = (body: unknown, status = 200) => Response.json(body, {
    status, headers: { "cache-control": status === 200 && !today ? "public, max-age=60, s-maxage=60" : "no-store" },
  });
  if (request.method !== "GET") return new Response(null, { status: 405, headers: { Allow: "GET" } });
  const params = new URL(request.url).searchParams;
  const language = params.get("lang") ?? "en";
  if (language !== "en" && language !== "tl") return json({ error: "Choose English or Tagalog." }, 400);
  const today = params.get("view") === "today";
  const date = today ? manilaDate() : params.get("date") || manilaDate();
  const slug = params.get("slug");
  const category = params.get("category");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
      (slug && slug.length > 200) || (category && category.length > 200)) {
    return json({ error: "Choose a valid reading date or topic." }, 400);
  }
  async function query(groq: string, values: Record<string, string | number> = {}) {
    return querySanity(env, groq, { ...values, language });
  }
  try {
    if (today) {
      const devotions = await query(DAILY_DEVOTIONS_QUERY, { date, categorySlug: env.FACEBOOK_DEVOTIONAL_CATEGORY_SLUG ?? DEFAULT_DAILY_DEVOTIONAL_CATEGORY });
      if (!Array.isArray(devotions) || devotions.length > 1) return json({ error: "Today's devotional could not be selected. Please try again." }, 503);
      return json({ date, devotions, categories: [] });
    }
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
      const featuredReadings = featured as Devotional[];
      const dailyCategory = env.FACEBOOK_DEVOTIONAL_CATEGORY_SLUG ?? DEFAULT_DAILY_DEVOTIONAL_CATEGORY;
      const daily = date === manilaDate() ? featuredReadings.filter(reading => reading.category?.slug.current === dailyCategory) : [];
      // The first featured CTA uses /devotion/today; keep its title/image in sync.
      let orderedFeatured = featuredReadings;
      if (date === manilaDate()) orderedFeatured = daily.length === 1 ? [daily[0], ...featuredReadings.filter(reading => reading._id !== daily[0]._id)] : [];
      return json({ date, devotions: items, featured: orderedFeatured, categories, total, page, pageSize });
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
