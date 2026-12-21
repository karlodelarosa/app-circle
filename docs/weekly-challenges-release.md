# Weekly challenges — release 0.2.0

Release date: December 21, 2026 (Asia/Manila).
Scope: five weekly missions, tagged completion stories, profile achievements,
completion celebration, personal/Circle progress, and gathering icebreakers.
Deployment is authorized by the user's December 21 instruction to finish Steps
4–7, commit, push and deploy; it supersedes earlier per-step stop instructions.

## Verification

- 287 unit/service/component/Worker tests pass; coverage exceeds unchanged gates
  (58% statements, 54% branches, 56% functions, 64% lines).
- All 32 public/authenticated desktop/mobile Playwright tests pass. The completion
  flow includes profile badges, private submission links, Circle responses and
  gathering integration; profile and composer axe scans pass.
- Four challenge SQL suites pass on an isolated schema with synthetic fixtures.
  A separate backfill check confirms existing timestamps and audit history remain
  unchanged. Temporary databases contain no copied member data.
- Type check, lint (five existing hook warnings), production build and bundle gate pass.
- Runtime audit: zero findings. Complete dependency audit: zero high/critical;
  three moderate build-only findings in the Workbox/glob chain remain. The glob
  advisory concerns brace-containing cwd/root inputs; this project builds a trusted
  repository in a fixed path with no braces. No user-supplied build paths or patterns
  are accepted. Do not force npm's suggested downgrade of the PWA plugin. Recheck
  the upstream fix by January 4, 2027.
- Router, Vite, Wrangler, cross-spawn/ws and build serializer security patches are
  included. A scoped serialize-javascript override keeps the existing PWA plugin
  while removing its high-severity advisory; service-worker generation is verified.

## Deployment order

1. Reconcile migration history (`npm run db:verify:linked`) and dry-run the pending
   contiguous migrations. The canonical project is `qrmpogczieanpahxxxkc`.
2. Apply `20261219020000_weekly_challenge_schedule.sql`,
   `20261220010000_weekly_challenge_completion.sql`, and
   `20261221010000_challenge_progress_and_gatherings.sql`. Feature settings default off.
3. Configure `SUPABASE_SERVICE_ROLE_KEY` as a Cloudflare **runtime secret** on
   `app-circle`; never place it in Vite variables, browser code or source control.
   Existing `SUPABASE_URL` and `SUPABASE_ANON_KEY` bindings are retained.
4. Build and deploy from the clean committed checkout, excluding unrelated Bible
   styling edits. Verify health, sign-in, public content and private RPC denial.
5. Enable only ELGC Barracks (`elgc`) using the validated administrator RPC.
   Verify an authenticated schedule/progress read under an active organization
   account without publishing a test post to the real community.
6. Record deployment/version evidence. Retain the feature switch as the immediate
   rollback control. Week 01 remains December 21–27; no dates are shifted.

## Upload maintenance and monitoring

Cloudflare invokes the scheduled handler at minute 17 of each hour. It lists at
most 100 abandoned challenge objects older than 48 hours, then deletes those
objects through the Storage API. Finalization and direct challenge-photo linking
reject objects older than 24 hours, preventing new references racing with cleanup.
Referenced challenge media cannot be deleted by authenticated clients before its
post metadata is removed. Logs contain only the event name and removed count.

Use Cloudflare scheduled-event status and existing client-error telemetry. Monitor
error rate and latency of challenge schedule/context/progress/completion RPCs,
feature-state refresh errors, and cron failures. Investigate error rates over 1%
for five minutes, or sustained p95 above 1 second. Never log story bodies, prayer
content, photos, private paths, member identifiers or credentials.

## Rollback

- Disable the organization's weekly-challenge setting via
  `set_circle_weekly_challenges_enabled(org_id,false)` with authorized admin context.
  This hides the feature and prevents new completions while preserving data.
- If necessary, restore the previous Worker version
  `557c7c92-f60b-4f31-883a-30f3963d8f08` using Wrangler's rollback command.
- Do not drop tables, delete submissions, remove migration history, or reverse
  additive schema changes during an application rollback. Old clients ignore the
  new metadata. Keep the runtime secret server-only; suspend the cron if needed.
- Recheck `/healthz`, sign-in, public content and the organization's disabled
  schedule after rollback. Future re-enablement preserves existing achievements.

## Release record

Released successfully on December 21, 2026.

- Application: https://circles.elgchurch.com
- Source revision: `34f2e11` (tag `v0.2.0`), pushed to `main` and the release branch.
- Cloudflare Worker version: `873b0b78-d189-42b9-9adc-1a02d1c9f396`.
- Three pending migrations applied successfully to the canonical production project.
- ELGC Barracks (`elgc`) enabled; Master organization remains disabled.
- Week 01 active: **Hello, Circles!**, December 21–27, 2026; five missions seeded.
- `/healthz` returns 200 with database `ok`. Sign-in, public organization and challenge
  routing return 200. A real browser verifies sign-in and the authenticated route gate
  without JavaScript exceptions. Anonymous context/progress RPCs return 401.
- Authenticated production schedule and progress reads verified using an existing
  active organization account context. No test story was published to the community.
- Runtime maintenance credential exists as a server-only Cloudflare secret. Hourly
  cron deployed (`17 * * * *`); production maintenance verification removed zero
  abandoned objects, as expected for the initial release.
- Clean committed checkout: 287 tests with coverage gates, 32 browser tests,
  production build, bundle limit and runtime audit pass. Isolated database suites
  and the quiet-backfill check pass.
- Unrelated Bible styling changes remain uncommitted in the original workspace and
  were excluded from this deployment.
