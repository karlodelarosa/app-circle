/** Pass this calendar date as $date; never slice a UTC ISO timestamp for Manila. */
export function manilaDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const part = (type: string) => parts.find((item) => item.type === type)!.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

// Resolve shared metadata without dropping existing inline uploads or Portable Text keys.
const imageProjection = `{...image, alt, caption}`
const richTextProjection = `[]{..., _type == "reference" => {"image": @->${imageProjection}}}`
const devotionProjection = `{
  _id, title, slug, devotionalDate, "language": coalesce(language, "en"),
  "summary": coalesce(summaryRichText${richTextProjection}, summary),
  "coverImage": coalesce(coverImageReference->${imageProjection}, coverImage),
  category->{_id, name, slug, description,
    "coverImage": coalesce(coverImageReference->${imageProjection}, coverImage)
  },
  mainScripture, "content": content${richTextProjection}, reflectionQuestions,
  "prayerGuide": prayerGuide${richTextProjection}, companionScriptures
}`

// Use perspective: 'published' on a production-dataset client for public consumers.
export const DEVOTIONS_BY_DATE_QUERY = `*[
  _type == "devotion" && coalesce(language, "en") == $language && devotionalDate == $date
] | order(title asc, _id asc) ${devotionProjection}`

export const DEVOTIONS_BY_CATEGORY_QUERY = `*[
  _type == "devotion" && coalesce(language, "en") == $language && category->slug.current == $categorySlug && devotionalDate <= $date
] | order(devotionalDate desc, _id asc) ${devotionProjection}`

export const DEVOTION_BY_SLUG_QUERY = `*[
  _type == "devotion" && coalesce(language, "en") == $language && slug.current == $slug
][0] ${devotionProjection} {
  ...,
  "translations": *[_type == "translation.metadata" && references(^._id)][0]
    .translations[].value->{"language": coalesce(language, "en"), slug}[defined(slug.current)]
}`

// The public daily reader and Facebook publisher must select the same reading.
export const DAILY_DEVOTIONS_QUERY = `${DEVOTIONS_BY_DATE_QUERY}[category.slug.current == $categorySlug][0...2]`
export const DEFAULT_DAILY_DEVOTIONAL_CATEGORY = "foundations"
