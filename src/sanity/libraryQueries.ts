import { inLanguage } from "./queries";

// Landing-page cards only; detailed readings continue to use the CMS's queries.ts.
const libraryFilter = `${inLanguage} && devotionalDate <= $date
  && ($categorySlug == "" || category->slug.current == $categorySlug)
  && ($search == "" || devotionalTitle[$language] match $search || pt::text(summary[$language]) match $search)`;

export function devotionalLibraryQuery(oldest: boolean) {
  return `{
    "items": *[${libraryFilter}] | order(devotionalDate ${oldest ? "asc" : "desc"}, _id asc) [$start...$end] {
      _id, "language": $language, "title": devotionalTitle[$language], "slug": slug[$language], devotionalDate,
      "summary": summary[$language],
      "coverImage": coverImageReference->{...image, alt, caption},
      category->{_id, name, slug,
        "coverImage": coalesce(coverImageReference->{...image, alt, caption}, coverImage)
      }
    },
    "total": count(*[${libraryFilter}])
  }`;
}
