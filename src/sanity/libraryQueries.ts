// Landing-page cards only; detailed readings continue to use the CMS's queries.ts.
const libraryFilter = `_type == "devotion" && coalesce(language, "en") == $language && devotionalDate <= $date
  && ($categorySlug == "" || category->slug.current == $categorySlug)
  && ($search == "" || title match $search || summary match $search || pt::text(summaryRichText) match $search)`;

export function devotionalLibraryQuery(oldest: boolean) {
  return `{
    "items": *[${libraryFilter}] | order(devotionalDate ${oldest ? "asc" : "desc"}, _id asc) [$start...$end] {
      _id, title, slug, devotionalDate, "language": coalesce(language, "en"),
      "summary": coalesce(summaryRichText, summary),
      "coverImage": coalesce(coverImageReference->{...image, alt, caption}, coverImage),
      category->{_id, name, slug,
        "coverImage": coalesce(coverImageReference->{...image, alt, caption}, coverImage)
      }
    },
    "total": count(*[${libraryFilter}])
  }`;
}
