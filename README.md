# Circles

Circles is a simple app for cell groups, small-group gatherings, and the people who make them meaningful.

It gives leaders and members one place to keep up with their circle, plan gatherings, welcome guests, and stay connected throughout the week.

## What you can do

- Create and manage cell-group gatherings
- Share gathering details through a public page
- Let guests RSVP or check in when they arrive
- Keep track of members, visitors, and new connections
- Record attendance and follow up with people
- Share announcements, photos, testimonies, and group updates
- Collect and respond to prayer requests
- Help people find a circle and express interest in joining

## Made for community

Circles is designed to support the life of a cell group beyond the meeting itself. It helps leaders prepare well, makes it easier for guests to take part, and gives everyone a clear way to stay informed and connected.

The app works alongside SheepCount, using the same member accounts and church information while giving cell groups their own focused space.

## Running the app

```bash
npm install
npm run dev
```

The signed-in area requires a SheepCount account or a Member ID created by a Circle leader. Public community pages and gathering invitations remain available without signing in.

### Weekly challenges

The first five weekly missions start December 21, 2026, using Monday–Sunday
weeks in Asia/Manila. The home feed and Circle overview show a challenge preview;
**Challenges** opens the schedule, mission details, and achievement previews.
Mobile users can also open Challenges from the account menu or leader **More**.
Released challenges open the existing sharing composer. Publishing a valid story
creates a tagged feed post and one completion; upcoming missions stay locked.
Completed missions earn profile achievements and a completion celebration. Home
shows personal/Circle progress, and gatherings link to their challenge and icebreaker.

Apply `supabase/migrations/20261219020000_weekly_challenge_schedule.sql` before
using the live schedule. It seeds existing organizations with the feature **off**.
An authenticated organization administrator can call
`set_circle_weekly_challenges_enabled(p_organization_id, p_enabled)` to enable or
disable their own organization; this also seeds missions for new organizations.
Apply `supabase/migrations/20261220010000_weekly_challenge_completion.sql` as well
before enabling submission. Direct client writes to challenge settings and
completion records are not allowed. Demo mode shows the five dated missions
without database writes. Live release states use the RPC's server time.

Run `supabase/tests/weekly_challenge_schedule.sql` and
`supabase/tests/weekly_challenge_completion.sql` in a safe test database after the
migrations. Challenge photos use a dedicated `organization/person/challenges/`
namespace. Finalization accepts uploads less than 24 hours old; retrying an uncertain
publish result reuses the upload and returns an existing completion when appropriate.
Abandoned objects older than 48 hours can be removed with
`node scripts/cleanup-challenge-uploads.mjs` in a server environment containing
`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Never expose the service-role key
through Vite/browser variables. The worker removes up to 100 unreferenced objects per run. The Cloudflare Worker
also runs the same maintenance hourly at minute 17, using its runtime-only secret.
Apply `supabase/migrations/20261221010000_challenge_progress_and_gatherings.sql`
for profile/progress reads, persistent gathering links and media-link guards.
See [release and rollback operations](docs/weekly-challenges-release.md). The approved behavior and build sequence are recorded in
[the challenge specification](SPEC-weekly-challenges.md) and
[the implementation checklist](tasks/weekly-challenges-plan.md).

### Member levels and rewards

Apply `supabase/migrations/20261231020000_member_growth.sql`, then run
`supabase/tests/member_growth.sql` in a safe test database. The feature is **off**
for every organization, and the Profile hides its level and reward cards until an
organization administrator turns on **Levels and rewards** in Community settings.
Switching on is quiet: earlier activity counts but is not announced.

XP is calculated, never stored, from activity since December 21, 2026 (Manila weeks):

| Activity | XP | Limit |
| --- | --- | --- |
| Weekly challenge | 100 | once per challenge |
| Gathering attended | 50 | 2 a week |
| Gathering reflection | 20 | 1 per gathering, 2 a week |
| Bible highlight | 10 | 1 a day, 3 a week |
| Ordinary post | 10 | 2 a week |

Prayers, comments, reactions and RSVPs earn nothing. Deleted or moderated posts lose
their XP, so a level can go down. Other members see only a level and title. Level
titles live in `circle_growth_levels`.

### Bible reader

Signed-in members can open **Bible** from navigation, the dashboard card, or
**More** on leader mobile navigation. The reader supports book/chapter selection,
previous/next chapter, text sizing, and a per-member last-opened location on the
current device. A thin toolbar stays below the app header while scrolling;
**Aa** opens the text-size controls. Chapter completion tracking is a later step.

Bible links use URL filters: `/bible?book=EPH&chapter=1` opens Ephesians 1,
and adding `&verse=13-14` shows only verses 13–14 (`&verse=13` selects one verse).
The `translation` parameter is optional; the saved/default translation is used
when it is omitted. URL book/chapter selections override the saved location.
`verseStart`/`verseEnd` and `verses=13-14` are also accepted. Controls update the
URL, translation changes retain the verse selection, and changing book/chapter
clears it. Filtering does not automatically highlight or share any verse.

In the Tagalog reader, tap a whole verse to highlight it and automatically share
it to the **entire organization**. Tap again to remove both the highlight and
its shared update. Personal highlights are saved per member and translation in
Supabase, so they restore across devices. Deleting a feed post keeps its personal
highlight. Demo mode simulates highlights and feed cards in session storage only.

Apply `supabase/migrations/20261219010000_bible_highlights.sql` before enabling
highlighting in a production build. The authenticated RPC saves the personal
highlight and organization feed post in one transaction; direct client writes to
the highlights table are not permitted. The feed retains its existing post type
and social permissions, with additional Scripture metadata for the reading card.
Run `supabase/tests/bible_highlights.sql` against a staging database after migration.
Without the migration, reading remains available and highlighting displays a retry
message. BSB and ASV support selectable verse highlights alongside Tagalog.
Apply `supabase/migrations/20261222010000_english_bible_translations.sql`
before deploying the English reader update.

Tagalog uses **Biblica® Open Ang Salita ng Diyos™** (`tgl_bib`) from the
[Free Use Bible API](https://bible.helloao.org/docs/), with attribution and a
CC BY-SA 4.0 license link displayed in the reader.

English uses **Berean Standard Bible** (`BSB`) and **American Standard Version
(1901)** (`eng_asv`) through the same Free Use Bible API. Both are public domain
and require no app key. Devotional main passages use BSB. The Bible reader retains
Tagalog as the initial choice, remembers the last successful selection, and moves
legacy NIV links and saved locations to BSB while preserving book/chapter.
Existing NIV highlights keep their original attribution and label.

Devotional library and detail routes are public without signing in; signed-in
members keep the app navigation. The worker inserts title, summary and cover-image
Open Graph/Twitter metadata into initial HTML for crawlers. Copied devotional links
include a `share` version to refresh previously cached previews; canonical URLs
remain clean. Devotional thumbnails use `/__share/devotional-image?slug=…&v=4`,
a public same-origin 1200×630 JPEG endpoint matching the gathering share flow.
A local JPEG is used if a published cover cannot be fetched. CMS outages return
HTTP 503 with `Retry-After` and `no-store` so generic success pages do not become
negative social previews. Existing messages can retain their earlier cached card;
copy and resend the new versioned link after deployment. “Copy share message”
adds a plain-text title, main scripture reference when available, the reading summary (or a general
invitation if empty), its versioned URL, and a closing “Circles by ELGC” credit alongside the existing link-only
action. The icon-only “Copy share image” control copies the cover as a PNG for
pasting into a message; its tooltip describes the action. “Download image” saves
the original JPEG for manual attachment when image clipboard access is unavailable.
Copy the share message separately when you also want the caption and link. Open Graph, Twitter, and document titles use
“Today’s Devotional: [Title] | Circles by ELGC”. On mobile, the icon below the cover expands section shortcuts and
closes after selection, Escape, or focus leaving the menu.

## Deploying to Cloudflare

Build the Cloudflare version:

```bash
npm run build:cf
```

Preview it locally with Wrangler:

```bash
npm run preview
```

Deploy it to Cloudflare Workers:

```bash
npm run deploy
```

The first deployment may ask you to sign in to Cloudflare. The Supabase URL and publishable key are included when the app is built, so make sure they are available in `.env.local` before deploying.

### Cloudflare dashboard setup

In **Workers & Pages**, create or connect a Worker to the `karlodelarosa/app-circle` GitHub repository. Use these settings:

| Setting | Value |
| --- | --- |
| Worker name | `app-circle` |
| Production branch | `main` |
| Root directory | `/` (repository root) |
| Build command | `npm run build:cf` |
| Deploy command | `npx wrangler deploy` |
| Version command | `npx wrangler versions upload` |

Add these as build variables before deploying:

| Variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | The Supabase project URL used by SheepCount |
| `VITE_SUPABASE_PUBLISHABLE_OR_ANON_KEY` | The Supabase publishable or anon key used by SheepCount |
| `VITE_TURNSTILE_SITE_KEY` | The Cloudflare Turnstile site key for public forms |

These are build-time values. Add them under the Worker's build settings.

The Worker also generates gathering preview metadata for Messenger and other
social apps. Deploy this version once so Cloudflare recognizes the Worker entry
point, then add these under **Settings → Variables and Secrets → Runtime** and
redeploy:

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | The same Supabase project URL used above |
| `SUPABASE_ANON_KEY` | The same public publishable or anon key used above |

Use only the public publishable/anon key here, never the Supabase service-role
key. Circles now has a Worker entry point in addition to its static assets, so
Cloudflare accepts runtime variables for this deployment.

### Existing invitation links

Older invitations use a Supabase Edge Function URL. Deploy the included
compatibility redirect after linking the Supabase CLI to the SheepCount
project:

```bash
npx supabase functions deploy circle-gathering-share --project-ref qrmpogczieanpahxxxkc
```

Set the Edge Function secret `CIRCLES_PUBLIC_ORIGIN` to
`https://circles.elgchurch.com`. New invitations use the normal public RSVP URL
directly; the Edge Function only keeps previously shared links working.

### Circle member accounts

Circle leaders can give app access to an active person who is already part of
their Circle. Existing SheepCount accounts are linked automatically. People
without an account receive a Member ID and a one-time temporary password. New
Member IDs use a short first-name-and-digits format such as `john-4827`.
Previously issued Member IDs remain valid and are not renamed.

Account access is managed from **My Circles → open a Circle → Our people →
Manage access**. Organization administrators can record a Discipleship badge
and then separately approve that person for leadership. Promotion changes a
generated Member ID into normal SheepCount email credentials; it does not move
the person out of their current Circle. New Circles can only be created by an
organization administrator and must be assigned to an approved leader.

Apply the current database migrations, then deploy the two authenticated Edge
Functions used for account creation and password changes:

```bash
npx supabase db push
npx supabase functions deploy circle-member-access --project-ref qrmpogczieanpahxxxkc
npx supabase functions deploy circle-change-password --project-ref qrmpogczieanpahxxxkc
npx supabase functions deploy circle-public-submit --project-ref qrmpogczieanpahxxxkc
```

Set `CIRCLES_ALLOWED_ORIGINS`, `CLOUDFLARE_TURNSTILE_SECRET`, and
`PUBLIC_RATE_LIMIT_SALT` as Supabase Edge Function secrets before deploying.
See [production operations](docs/production-operations.md) for migration,
tenant-test, backup/restore, monitoring, rollback, and retention procedures.

The functions use Supabase’s built-in project secrets. Do not add or expose a
service-role key in Cloudflare or in browser environment variables.

### Circle content assignments

Gatherings, galleries, testimonies, and Circle announcements always show their
destination before publishing. After applying the latest migration, existing
content is intentionally marked **Needs review** and is hidden from private
Circle detail pages until an organization administrator confirms or corrects
it under **Publish → Content assignments**. Public organization pages remain
available during this review. Reassignment keeps existing links and media;
gatherings with RSVP or attendance records cannot be moved.

After saving the settings, Cloudflare will build and deploy every new commit pushed to `main`. Other branches can use the version command to create a version without replacing the production deployment.

## Sanity devotionals

Daily devotional readings use the existing ELGC Sanity production CMS. See [integration and local setup](docs/sanity-devotionals.md).
