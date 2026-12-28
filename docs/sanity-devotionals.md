# Sanity devotionals

Circles reads the existing ELGC CMS (`7nvpldws`, `production`) through
`GET /api/devotionals`. It uses API version `2026-12-22`, the `published`
perspective, and Sanity's API CDN. No Sanity content is created or modified.

`src/sanity/queries.ts` is copied from
[elgc-content/src/queries.ts](https://github.com/karlodelarosa/elgc-content/blob/main/src/queries.ts).
Keep it aligned with that source when the CMS changes. Circles adds only the
`translations` slugs, the exported language filter, and the daily query. It supplies the Manila date
helper and date, category, and slug queries, including reusable-image projections.
The endpoint adds a category-list query for topic navigation. The landing page
uses `view=library` with `q`, `category`, `sort=newest|oldest`, and `page` filters.
Library results contain six summary cards per page plus a total count; the daily
feature is fetched independently with the existing CMS date query. Future-dated
readings remain excluded from the library until the selected reading date.

- `/devotionals`: today's featured reading and the latest published readings on or before today, using the Asia/Manila calendar date.
- `/devotionals?date=2026-12-22`: readings for a specific date.
- `/devotionals?category=worship`: published topic readings up to the selected date.
- `/devotionals/more-than-an-emotion`: a published reading by slug.

A missing daily reading displays an empty state; it never silently substitutes a
previous day's devotional. The reader supports Portable Text summaries, content,
and prayer guides; legacy string summaries; inline and reusable images; reflection
questions; and scripture links to Circles' Bible reader. The existing Circles theme
is retained. The reading layout uses a cover header, a dedicated Personal Reflection
card, and a desktop companion sidebar with section links, Prayer Guide, and Further
Reading. Further Reading comes from the CMS `companionScriptures` field. On mobile,
companion cards stack after the teaching and reflection, with section shortcuts
below the header. Only populated fields produce cards. The main scripture passage
is displayed below the summary using Circles' existing Bible providers (NIV when
configured, otherwise Ang Salita ng Diyos in Tagalog), limited to the CMS verse
range and shown with its attribution. The cover reference jumps to that passage;
Further Reading still opens the Bible reader.

Progress tracking, saved readings, and reading preferences are outside
this initial integration.

## Copying and sharing

The icon-only button on the cover copies the canonical devotional URL with its language and preview version, omitting browsing filters and section fragments. The Cloudflare worker injects per-reading
Open Graph and Twitter metadata into the initial HTML, so crawlers can read the
published title, plain-text summary, and thumbnail without running JavaScript.
Thumbnail selection follows the same order in library cards, featured readings, the reader, and shared images: the devotional cover, then its category cover, then the branded Circles default (`/assets/circles-devotional-default.jpg`). Both reusable-image references and older category uploads are supported. Failed image loads also advance through this chain. Shared images use Sanity’s image CDN at 1200 × 630, with a 1200 × 630 Circles JPEG as the final fallback. Metadata responses cache for 60 seconds.
The existing reader route and sign-in behavior are unchanged.

## Access and local development

The production dataset was verified readable without a token. The browser calls
Circles' own origin, and only the worker calls Sanity. Sanity CORS changes are not
needed. Vite development and preview use the same endpoint implementation.

Run `npm run dev` for local development. Production uses the Cloudflare worker;
`wrangler.jsonc` runs the worker before static assets so API, health, telemetry,
and public sharing routes are handled before the SPA fallback. Serve the
build with the worker rather than a static-only host.

If the dataset becomes private, store a read credential as the Cloudflare secret
`SANITY_API_READ_TOKEN` (`npx wrangler secret put SANITY_API_READ_TOKEN`). For local
Vite use an uncommitted `.env.local`; for local Wrangler use an uncommitted
`.dev.vars`. Never prefix this credential with `VITE_` or commit it. The endpoint
uses it only in the server's Sanity Authorization header. The endpoint intentionally
serves published devotional content to app consumers; it does not serve drafts.

Responses are cached for 60 seconds in addition to Sanity CDN caching. Failures
are not cached and expose a generic retry message. The PWA excludes API requests
from its navigation fallback.

## Verification

Daily Facebook Page publishing reuses the exact-date query and the reader's
message/URL helpers. It is disabled by default. See
[Facebook devotional publishing](facebook-devotional-publishing.md) for category
configuration, free-tier limits, dry runs, manual commands, and activation.

Unit and component tests cover Manila date boundaries, endpoint configuration,
credential handling, failure states, rendering, unsafe links, and reading navigation.
`e2e/devotionals.spec.ts` checks the December 22, 2026 reading fixture on
desktop and mobile, including reload, topic browsing, empty states, accessibility,
and horizontal overflow. Provider responses in UI tests use fixed fixtures so network delays and author
edits cannot change test outcomes. Live production API and sharing metadata are
verified separately after deployment.

## Release and rollback

Release 0.3.0 includes the Sanity integration, devotional landing and reader,
sharing metadata, inline main scripture, Bible URL filters, and Bible layout
updates. It uses the existing Sanity production dataset and existing Supabase
schema. Deploy the production build with the Cloudflare worker and verify
`/healthz`, `/api/devotionals?view=library`, and a devotional detail page's initial
Open Graph metadata.

The preceding production Worker version is
`4a1d5e16-d2c1-4411-943b-c7fc94c51cbf`. If critical reading, sign-in, or public
submission flows regress, run `npx wrangler rollback` targeting that version and
repeat the health and public-submit checks. No content rollback is required.

### Today's memorable URL

`/devotion/today` defaults to Tagalog; `?lang=en` explicitly selects English. It opens the unique published devotional for the current Asia/Manila calendar date in the Facebook publisher’s configured category (`FACEBOOK_DEVOTIONAL_CATEGORY_SLUG`, default `foundations`). The page and publisher share the same query; multiple matches block daily selection. It keeps the short URL in the address bar and supplies the reading's title, summary, and thumbnail in server-generated Open Graph and Twitter metadata. The featured reading button and the reader’s Copy link action on this route use this URL. Copy share message always uses the reading’s permanent `/devotionals/:slug` URL, preserving the selected language, so opening a shared message later still shows the same reading. If today's reading is missing, the reader shows its empty state rather than an older reading.

Daily HTML and `/api/devotionals?view=today` responses use `no-store`, and daily HTML bypasses the Worker edge cache. Archived reading previews retain their 60-second server cache. The Facebook publisher requests a fresh scrape of the reading’s permanent `/devotionals/:slug` URL before each new post; if Facebook does not confirm the refresh, publication stops before creating a post. Other social platforms manage their own preview caches.

### Mobile reader layout

Below 640px, copy link and copy share message stay in one compact row at the cover's top right. Image copy/download controls are hidden together with their surrounding UI; desktop controls remain available. The collapsed full-width Go to section navigation follows the summary, lists scripture, teaching headings, reflection, prayer, and further reading, and closes after focusing and smoothly scrolling to a selection. Reduced-motion preferences use an instant scroll. Content stays expanded, with 16px gaps between reader sections. Header, bottom navigation, content rendering, and CMS fields are unchanged.

### Devotional languages

The public library has an compact globe/TL/EN language switcher on the library and reader. The URL is the source of truth: `?lang=en` selects English and `?lang=tl` selects Tagalog. This applies to `/devotionals`, `/devotionals/:slug`, `/devotion/today`, and `/api/devotionals`. Browsing, filters, pagination, reader navigation, and copied links preserve the selection. The bare `/devotion/today` URL defaults to Tagalog. Library and archived URLs without `lang` remain English; Unsupported API language values return 400.

For example, share `/devotion/today?lang=tl` for today's Tagalog reading or `/devotionals/<tagalog-slug>?lang=tl&share=5` for a specific reading. Each devotional is one CMS document whose `devotionalTitle`, `slug`, `summary`, `content`, `reflectionQuestions`, and `prayerGuide` fields hold `en` and `tl` values; the date, category, cover, and scriptures are shared. A devotional is available in a language only when that language has a slug. The CMS `title` is internal and never shown. On a specific reading, the switcher follows the other language’s slug from the same document; it never invents a translated slug. Missing Tagalog content shows the empty state; it never falls back to an English reading. Daily selection and duplicate checks run within the selected language.

Copied share messages use the selected reading's title and summary, with translated headings, invitation, and fallback summary. Server-rendered social previews and thumbnail requests preserve the language too. Tagalog readings use ASD for the embedded scripture passage. The existing automated Facebook publisher continues to select English explicitly.

### ASD verse numbering

CMS references follow English/KJV numbering. Devotional scripture rendering, scripture links, and copied share messages resolve the verified ASD numbering difference in 2 Corinthians 13: English verses 12–13 correspond to ASD verse 12, and English verse 14 corresponds to ASD verse 13. Ranges include the native ASD verses once, and the reader explains the differing reference. The provider's original text and attribution are preserved. See the [ASD chapter and footnote](https://bible.helloao.org/api/tgl_bib/2CO/13.json). This mapping applies only to devotional references; the Bible reader's selected verse numbers remain native to its translation. Unknown missing passages still show the retry state rather than substituting an unverified verse.

Daily navigations bypass the PWA’s precached HTML shell so new visits can load the latest deployed reader. An already-open tab may still need the existing **Update** prompt to activate a waiting app version.
