# Daily Facebook devotionals

The existing Cloudflare Worker can publish one devotional link post per Facebook
Page and Manila calendar date. Automatic posting and the first comment were
initially disabled. The operator approved production activation on December 24,
2026; both enable flags are now explicitly set to `"true"` in `wrangler.jsonc`.
Missing flags still default to disabled in code.

## Behavior

- Daily trigger: `0 22 * * *` UTC, **6:00 AM Asia/Manila** the following calendar day.
  The existing `17 * * * *` cleanup cron continues independently.
- The existing Sanity exact-date query runs with `perspective=published`, then
  filters the resolved category by slug. Default: **Foundations**, slug `foundations`.
  Zero matches skips; two or more matches skips with a warning. There is no
  previous-day fallback. A late trigger from a previous Manila day is skipped.
- The publisher and daily reader reuse `devotionalShareMessage()` and
  `devotionalShareUrl()` from `src/lib/devotionalShare.ts`. The post caption,
  attached link, and first comment all use the permanent devotion URL
  `https://circles.elgchurch.com/devotionals/<slug>?lang=en&share=5`. The bare daily URL now defaults to Tagalog; the English publisher uses an explicit language. Caption punctuation, whitespace,
  scripture ranges, and branding are preserved. Shared posts continue to open the same reading on later days.
- Meta receives `message`, `link`, and `published: true` at
  `POST https://graph.facebook.com/v27.0/PAGE_ID/feed`. The existing public Open
  Graph metadata supplies the preview. Before creating a new post, the publisher
  sends an authenticated `POST /v27.0/?id=DEVOTIONAL_URL&scrape=true` to refresh
  Facebook's cached title, summary, and thumbnail. The refresh
  is best effort: if it is not confirmed, the publisher logs a
  `devotional_facebook_preview` warning with a safe reason, HTTP status, and Meta
  code, then posts anyway. The worst case is an outdated or missing preview. Dry runs and already-published dates do not
  refresh or post. Facebook controls final preview rendering; this code does not
  upload a photo or override the preview.
- The authenticated admin endpoint is `POST /api/devotional-facebook`.
  It accepts only `dry-run` and `publish`; the browser UI cannot trigger it with
  an ordinary Circles session. Manual publishing works while the cron is disabled.

## Free-tier compatibility and limits

Checked against official documentation on December 24, 2026. No new package,
paid service, subscription change, Sanity model, or Codex automation is needed.
Existing account-wide usage shares these quotas; inspect your dashboards before
activation. No production account usage or billing setting was changed.

| Service | Free allowance | Increment from this feature |
| --- | --- | --- |
| Workers | 5 cron triggers/account; 100,000 requests/day; 10 ms CPU per HTTP/cron invocation; 50 subrequests/invocation | This Worker uses 2 cron triggers total. One daily trigger; at most one DO subrequest from it. It forwards work instead of parsing content in the cron. |
| SQLite-backed Durable Objects | 100,000 requests/day; 13,000 GB-s/day; 5M rows read/day; 100,000 rows written/day; 5 GB account storage | One DO invocation/day; a few ledger reads and two small writes for a successful post. One permanent metadata record/day/Page, typically well under 1 KB. No alarms, timers, or open connections. |
| Sanity | 1M API CDN requests/month; 250,000 API requests/month; 100 GB bandwidth/month | Normally 28–31 API CDN queries/month, plus manual checks and ordinary preview crawls. Query returns at most two small projections. No writes or assets added. |
| Meta | Organic Page posting uses the Graph API; app/Page rate limits apply | One preview refresh and at most one publishing request/day, plus explicitly requested manual attempts. No ads or paid Meta products. Rate-limit and permission failures stop; no retry loop. |

Network waits do not count as Worker CPU. The Sanity and Meta requests time out
after 10 and 15 seconds respectively. The Durable Object has its own CPU limit;
the request path performs only small JSON/text and ledger operations. Local tests
and a Wrangler dry-run verify functionality/configuration, but cannot certify
production CPU usage or available account-wide quota. After a disabled deployment,
check Worker CPU metrics during a dry run before enabling. If a quota or CPU limit
is hit, leave publishing disabled and optimize within Free; do not upgrade.
On Workers Free, exceeding Durable Object allowances can fail operations rather
than incur paid-plan overages. Retain the Free subscription and avoid paid add-ons.

Sources: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/),
[Durable Object pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/),
[Durable Object limits](https://developers.cloudflare.com/durable-objects/platform/limits/),
[Sanity pricing](https://www.sanity.io/pricing),
[Meta Page feed](https://developers.facebook.com/docs/graph-api/reference/page/feed/),
[Meta publishing guide](https://developers.facebook.com/docs/pages-api/posts/).

## 1. Prepare Meta credentials

1. Use your Meta developer account to create/select the app for your own Page.
   Use a Facebook account with permission to create content on that Page.
2. In Meta's Graph API Explorer, select that app. Request `pages_show_list`
   to find the managed Page, and `pages_manage_posts` plus
   `pages_read_engagement` for Page publishing. The Page feed documentation is
   authoritative for your selected API version. Meta may require App Review,
   advanced access, business verification, or a Live app depending on ownership
   and who uses the app; follow the app dashboard's requirements. Do not purchase
   a subscription to bypass a missing permission. No Facebook Login UI is added
   to Circles by this change.
3. Obtain a long-lived User token through Meta's server-side token-exchange flow,
   then request `GET /me/accounts?fields=id,name,access_token,tasks` using it.
   Select the intended Page's **Page access token** and numeric Page ID. The
   required content-creation task must be assigned. A User token or app token is
   not a substitute for the Page token.
4. Check the token's app, Page, permissions, and validity using Meta's Access Token
   Debugger. A Page token derived from a long-lived User token can have no fixed
   expiration, but remains revocable (for example when roles or passwords change).
   See [Meta's long-lived-token instructions](https://developers.facebook.com/docs/facebook-login/guides/access-tokens/get-long-lived/).
5. Store only the resulting Page token in the Worker. The running publisher does
   not need your App Secret or User token. Never paste credentials into source,
   URLs in shell history, Sanity, `VITE_*` variables, or a chat transcript.

## 2. Configure and deploy with publishing disabled

Run these steps only when you are ready to configure the integration. They modify
Cloudflare configuration, but do not publish a Facebook post.

1. In `wrangler.jsonc`, retain `FACEBOOK_PUBLISHING_ENABLED: "false"`. Set
   `FACEBOOK_DEVOTIONAL_CATEGORY_SLUG` to the category's actual Sanity slug
   (`foundations` by default), and verify `FACEBOOK_PUBLISH_ORIGIN` is the public
   Circles origin. Keep `FACEBOOK_GRAPH_API_VERSION` on a supported version
   (default `v27.0`). Do not change the existing cleanup trigger.
2. Use the interactive secret prompts; do not append secret values to commands:

   ```sh
   npx wrangler secret put FACEBOOK_PAGE_ID
   npx wrangler secret put FACEBOOK_PAGE_ACCESS_TOKEN
   npx wrangler secret put FACEBOOK_PUBLISHING_ADMIN_TOKEN
   ```

   For the admin token, generate a random value in your password manager, at least
   32 characters (for example 64 random hexadecimal characters). Save it there for
   local CLI use. This is a separate credential from the Meta Page token. If your
   dataset needs it, the existing server secret `SANITY_API_READ_TOKEN` is reused;
   the current public dataset needs no new Sanity token.
3. Build and deploy only after reviewing the change:

   ```sh
   npm run build:cf
   npx wrangler deploy
   ```

   Wrangler creates the SQLite-backed namespace through `new_sqlite_classes`.
   Do not replace this with `new_classes` (the legacy storage backend) or delete
   the migration after deployment. This deployment registers the daily trigger,
   which only logs `disabled` until explicitly enabled. These commands avoid
   redeploying unrelated Supabase functions.

## 3. Perform a dry run

1. In a local terminal, set the deployed origin and read the admin token without
   putting its value in shell history (zsh):

   ```sh
   export FACEBOOK_PUBLISH_URL=https://circles.elgchurch.com
   read -rs 'FACEBOOK_PUBLISHING_ADMIN_TOKEN?Publishing admin token: '
   export FACEBOOK_PUBLISHING_ADMIN_TOKEN
   ```

2. Run:

   ```sh
   npm run devotional:facebook:dry-run
   ```

3. Verify `date` is today's Manila date, `category` is correct, `pageId` is the
   intended Page, and `message`/`link` exactly match the reader's copy action.
   JSON escapes line breaks as `\n`; the actual message contains real newlines.
   `ready` means one matching devotional exists. `no_devotional` and
   `multiple_devotionals` explain content skips. A dry run never calls Meta or
   writes a publication claim. It can work without a Meta Page token, so `ready`
   does not validate Meta credentials or permissions.

For local development, put Worker secrets in ignored `.dev.vars`, run
`npm run build` and `npx wrangler dev --local`, and use
`FACEBOOK_PUBLISH_URL=http://localhost:8787`. The CLI reads the admin token from
the terminal environment, not from `.dev.vars`. Local ledger storage is separate
from production: a local live publish would not protect against a later production
publish. Use the deployed endpoint for an approved live test, or a separate test
Page for local live testing.

## 4. Manually publish one test post — only after explicit approval

This creates a real visible post. Prefer a separate test Page and matching Page
token if the intended Page should not receive a test. After approval:

1. Re-run the dry run and review the Page ID, message, and preview URL.
2. Replace `YOUR_PAGE_ID` below with the exact numeric ID shown by the dry run:

   ```sh
   npm run devotional:facebook:publish -- --confirm-page YOUR_PAGE_ID
   ```

3. Expect `published` and a `postId`. Open the Page and verify the text, link,
   and preview. A repeat invocation must return `already_published` without
   another Meta POST. A manual success counts as that Page's publication for the
   whole Manila date, including a later daily cron. Deleting the Facebook post
   does not clear this protection.
4. `needs_review` means the request may have reached Meta; inspect the Page
   before any further action. Automatic publishing remains disabled throughout.

## 5. Enable daily publishing — only after separate explicit approval

1. Confirm the disabled dry run and approved manual test succeeded. Check the
   Cloudflare account remains on Workers Free, has room for two triggers in this
   Worker (five/account), and current request/storage/CPU usage is within limits.
2. Set `FACEBOOK_PUBLISHING_ENABLED` to `"true"` in `wrangler.jsonc`, retain the
   category setting and both cron expressions, then deploy:

   ```sh
   npm run build:cf
   npx wrangler deploy
   ```

3. Allow up to 15 minutes for cron changes to propagate. The next due run is
   6:00 AM Manila; enabling after 6:00 AM does not backfill that day. Use an
   approved manual command if a same-day post is needed.
4. Watch Worker scheduled events and `npx wrangler tail --format json` for
   `event: "devotional_facebook"`. Outcomes include `published`,
   `already_published`, `no_devotional`, `multiple_devotionals`, `disabled`,
   `stale_schedule`, `cms_error`, `configuration_error`, `needs_review`, and
   `storage_error`. No external log service is used. Logs omit credentials and
   message content. Warning outcomes use `console.warn`; operational errors mark
   the cron invocation as failed.
5. To stop, set the flag back to `"false"` and redeploy. Keep the ledger namespace
   and migration intact. Rotate a compromised admin token separately. Do not
   create a same-named secret for the enable flag; manage it in one place.

## Optional first comment

The Worker can post one fixed comment as ELGC immediately after a new devotional
post is confirmed and its post ID is durably saved. It does not add comments to
previously published posts when publishing is invoked again.

The dry run includes `commentMessage` and `commentEnabled`. The preview is:

```text
📖 Read the full devotional in Circles:
https://circles.elgchurch.com/devotionals/<slug>?lang=en&share=5

Follow ELGC:
Instagram: https://www.instagram.com/elgc.official/
TikTok: https://www.tiktok.com/@elgchurch
```

Profile URLs are configured using `FACEBOOK_INSTAGRAM_URL` and
`FACEBOOK_TIKTOK_URL`. `FACEBOOK_COMMENT_ENABLED` defaults to `"false"` independently
of automatic post publishing. No `@followers` notification is attempted; support
for that tag has not been verified in the official API.

Before enabling, grant `pages_manage_engagement` and its dependencies (Meta lists
`pages_read_user_content` and `pages_show_list`) to the app/token, keeping existing
publishing and `business_management` permissions. Obtain an updated long-lived
Page token and save it with the exact command
`npx wrangler secret put FACEBOOK_PAGE_ACCESS_TOKEN`, pasting the token only at
the secret-value prompt. See [Meta's permission reference](https://developers.facebook.com/docs/permissions/).
Do not put token values in secret names or source files.

After reviewing the dry-run comment and confirming permissions, set
`FACEBOOK_COMMENT_ENABLED` to `"true"` and deploy. This setting affects new manual
posts as well as scheduled posts; enabling it does not itself send a comment.
Automatic publishing stays disabled until separately enabled. A live comment
test requires approval and a new approved devotional post; the existing test post
will not be reposted or commented on retroactively.

A transaction saves a pending comment claim in the existing publication record
before `POST /POST_ID/comments`. On success it stores `commentId`; uncertainty
stores `needs_review`. A crash/final-write failure leaves the pending claim.
Neither state is automatically retried. A comment failure never changes a
successfully published post into a failed post, and never republishes it. Inspect
the Page before manually adding a missing comment. Comment outcomes appear in
the publishing result and logs under `devotional_facebook_comment`, without raw
upstream messages or credentials. Comments can be deleted using Facebook's UI;
their claims remain recorded.

The comment adds at most one Meta request and two small SQLite writes per new post,
using the existing daily trigger and ledger. It adds no dependency, service,
Sanity query, timer, or recurring subscription.

The first-comment implementation passed the full 388-test suite, production
build/typecheck, and lint (five existing warnings). It was deployed with both
`FACEBOOK_COMMENT_ENABLED=false` and `FACEBOOK_PUBLISHING_ENABLED=false` for dry-run
preview. No live comment was sent. The original devotional message is unchanged.

## Duplicate prevention and recovery

An operator-confirmed deleted test post can be reset through the authenticated
admin endpoint using action `reset-deleted-post`, the exact `confirmPageId`,
`postId`, and `attemptId`, and `confirmDeleted: true`. It only affects today's
matching published record and requires both automation flags to be disabled.
The Worker verifies the token's Page identity, checks the old post is missing
(or absent from a complete published-post listing covering its creation), then
atomically archives the record under `deleted-test:DATE:POST_ID` and deletes the
active date claim. Authentication failures, incomplete listings, existing posts,
or record mismatches leave the claim untouched. This is not an automatic retry.

For the December 24 activation, the operator confirmed deleting test post
`106901505595286_1162701553341472` and approved this reset. A temporary scoped
`FACEBOOK_RESET_ADMIN_TOKEN` was used for reset/dry-run access only; it cannot
publish and is removed after verification. The ordinary admin token is unchanged.
The reset succeeded, both activation flags were deployed as `true`, and dry runs
on the production domain and workers.dev returned `ready` for December 24 with
`commentEnabled=true` and no active claim. The temporary credential was deleted,
its revocation verified with HTTP 401, and its local credential file removed.
No immediate post/comment was sent; the first eligible scheduled run is December
24 at 06:00 Asia/Manila. The full suite, production build/typecheck, and lint
passed (the five existing lint warnings remain).

Each Page has one Durable Object with a `publication:YYYY-MM-DD` key. Category or
devotional edits cannot bypass the date claim. An atomic transaction stores a
pending attempt before calling Meta; the response updates that same record with
the post ID or a review status. Records retain only small publication metadata,
not captions or credentials. They are not automatically expired, so old claims
cannot quietly become publishable again.

Meta and Cloudflare cannot share a database transaction. A timeout, malformed
response, API error, crash, or failed final ledger write therefore blocks blind
retries. This deliberately favors avoiding duplicate posts over guaranteed delivery.
There is no claim that Meta offers an exactly-once publishing guarantee.

For today's failed/uncertain attempt, check the actual Facebook Page (and Meta
Business Suite) for the title/link first. If a post exists, leave the claim intact.
If no post exists, fix credentials/permissions if needed, wait at least five
minutes after `publication.attemptedAt`, and obtain explicit approval for a retry.
Read `publication.attemptId` from a fresh dry run, then use:

```sh
npm run devotional:facebook:publish -- --confirm-page YOUR_PAGE_ID --retry-confirmed-not-published ATTEMPT_UUID
```

This flag is the operator's assertion that the Page was checked and no post
exists. It is never used automatically. It permits one new atomic attempt only
for that exact non-successful claim after the waiting period; concurrent retries
with the old ID cannot duplicate it. Published records cannot be overridden.
There is no historic-date override or automatic backfill.

## Verification

```sh
npm test
npm run typecheck
npm run lint
npm run build
npx wrangler deploy --dry-run
```

Unit/component tests cover exact clipboard parity, Manila date boundaries,
category parameters, missing/ambiguous results, atomic claims, repeated and
concurrent invocations, pending claims after storage failures, controlled retries,
Meta failures, server authorization, input bounds, CLI safety, and cron isolation.
Live Facebook publishing and daily enablement require approval and are not part
of automated verification.

Implementation verification: the full suite passed (378 tests); typecheck and
production build passed; lint had no errors and five pre-existing hook warnings.
Wrangler's deployment dry-run accepted the SQLite migration and bindings. A local
workerd test with synthetic Sanity/Meta responses verified exact link output, a
single simulated POST under concurrent requests, and persistent duplicate
protection after restarting the process. No live Meta request was sent.
A subsequent deployment smoke check identified `redirect: "error"` as unsupported
at the pinned Workers compatibility date. Sanity and Meta Worker requests now use
`redirect: "manual"` and reject 3xx responses without following them. A real local
workerd request confirmed that the old mode throws before network I/O and the
supported mode reaches Sanity.
The fix was deployed with `FACEBOOK_PUBLISHING_ENABLED=false`; the production
`/api/devotionals?date=2026-12-24` endpoint returned HTTP 200 and the assigned
Worship devotional. The fix's 37 focused tests, production build, and lint passed
(the same five pre-existing lint warnings remain). No Facebook publish was run.

## Retained link-post format — December 24, 2026

After the Messenger photo-post experiment, the operator chose to retain the
original 06:00 link-post format: the existing caption and devotional URL,
Facebook's clickable website preview, and the first follow-up comment. The
photo-post change was reverted; existing posts and daily publication claims
remain intact. Meta app 1500360285530267 was renamed from Circles Devotional
Publisher to **ELGC Devotional Publisher** in App settings → Basic. The saved
display name was verified in the Meta dashboard. No credential or permission
changes are needed for this display-name change.

## Daily short URL and preview refresh — December 25, 2026

The public daily API (`/api/devotionals?view=today`), server-rendered share preview,
reader, and publisher now share the exact-date, configured-category query. The
category remains `FACEBOOK_DEVOTIONAL_CATEGORY_SLUG` (default `foundations`). Multiple
matches block daily selection; missing content never falls back to another date
or topic. Today's featured carousel prioritizes the same unique daily reading; if that
selection is missing or ambiguous, other readings remain in the library without
a misleading daily featured link.
The daily HTML and API responses use `no-store`, and the daily route bypasses the
Worker edge cache; archived reading/image caching is retained. The image URL is
slug-specific, so each day's preview refers to its own public JPEG.

The CLI allows 65 seconds for the bounded CMS, refresh, post, and comment requests.
The refresh uses the existing Page token in the Authorization header, never in
the URL or logs, and rejects redirects, timeouts, malformed responses, and Meta
errors. If the refresh crosses Manila midnight, publication stops before taking
a date claim. No new permission, CMS field, schedule, dependency, or storage
migration is added. Existing posts and publication claims are retained.

Reference: [Meta's URL update API](https://developers.facebook.com/docs/graph-api/reference/url/#updating).


## Permanent Facebook post URLs — December 29, 2026

The publisher now uses `devotionalShareUrl(reading.slug.current, origin, "en")`
for the caption, attached link, preview refresh, and follow-up comment. Opening
a post on a later day still opens the original reading. The public
`/devotion/today` quick link remains available. No access-token, permission,
schedule, or storage changes are required.

### Investigation of missing 06:00 posts

Read-only production checks on December 29 confirmed that the `0 22 * * *`
trigger is registered and automatic publishing is enabled. Cloudflare’s
`workersInvocationsScheduled` history records successful invocations on December
24–25 and `scriptThrewException` on December 26–28 at approximately 06:00 Manila.
Detailed Worker logs were not enabled, so these records do not identify the
underlying exception or establish whether Meta credentials were involved.

The deployed category was `worship` during the failed runs, although the
published English readings for those dates are in `foundations`. The deployed
category was corrected to `foundations` on December 28 at 17:56 Manila. A category
mismatch alone ordinarily returns `no_devotional`, so it does not fully explain
the recorded exceptions.

The publisher selects English and skips dates without an English match. A later
check on December 29 found one English `foundations` reading for every date from
December 23 through January 5.

With stored logs enabled, the December 29 06:00 run recorded
`preview_unavailable`: the refresh added on December 25 was not confirmed, and
the publisher then stopped before posting. The December 26–28 runs also saved no
publication record, consistent with the same cause. The refresh no longer blocks
posting. The December 29 publisher invocation lasted 15.4 seconds, matching the
refresh's 15-second timeout, although Facebook's crawler had fetched the page
successfully. The new `devotional_facebook_preview` warning records the reason. Missed dates are not backfilled.


### Stored logs enabled — December 29, 2026

Stored Worker logs and invocation logs are enabled at 100% sampling; query
strings are redacted and tracing remains disabled. The same settings are saved
in `wrangler.jsonc` so future deployments preserve logging. This settings-only
change does not deploy pending application changes or alter cron triggers.

The operator confirmed the account is on Free. No subscription, payment,
usage-model, or Logpush setting is changed. Under the current Free Observability
plan, the account shares a 0.5 GB/day ingestion allowance and seven-day retention;
Cloudflare stops ingesting new logs at the daily limit instead of charging
overages. See https://developers.cloudflare.com/observability/pricing/.
