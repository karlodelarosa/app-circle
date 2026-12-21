# Weekly Challenges — implementation checklist

Source: [SPEC-weekly-challenges.md](../SPEC-weekly-challenges.md).
UI reference: [weekly-challenges-ui.png](../docs/references/weekly-challenges-ui.png).
Dedicated files preserve the unrelated incomplete tasks/plan.md and tasks/todo.md.
December 21 authorization: finish Steps 4–7, then commit, push and deploy. This
supersedes the earlier per-step stop points. See docs/weekly-challenges-release.md.

## Step 1 — Save agreed specification
- [x] Capture first five missions, Manila dates, completion flow and lifecycle rules.
- [x] Record feed/profile/progress/gathering contracts and feature boundaries.
- [x] Preserve supplied UI image and distinguish illustrative content from requirements.
- [x] Save ordered implementation checklist without changing application code.
Verification: inspect files, image existence and git diff whitespace; no runtime tests
required for documentation-only work.

## Step 2 — Challenge schedule and viewing
Depends on Step 1. No completion writes in this step.
- [x] 2a: Add organization-scoped schema, authorization, feature switch and five seed
  records, including prompts/icebreakers/badge metadata. Verify SQL isolation and dates.
- [x] 2b: Add typed schedule service, Manila time states and demo fixtures. Verify
  boundary instants, feature-disabled state and released denominator with focused tests.
- [x] 2c: Add Challenges entry/list, home card and challenge detail using reference.
  Verify upcoming/current/past, loading/error/empty, keyboard and mobile states.
Checkpoint: focused tests/build pass; card opens correct mission; user review.

### Step 2 evidence — December 19, 2026
- Five organization-scoped missions seed disabled; admin-only enablement initializes
  future organizations too. Direct client writes are not granted.
- Schedule RPC returns server time; UI uses monotonic elapsed time, refreshes at
  release boundaries and reloads configuration when returning to the app.
- Desktop navigation, mobile account menu/More, home feed and Circle overview link
  to the schedule and mission detail. Completion stays disabled until Step 3.
- Focused challenge service/context/page tests: 15 passed. Full unit suite: 271 passed.
- Four new desktop/mobile Playwright checks pass, with no axe violations on schedule
  and detail; layouts checked at 320, 768, 1024 and 1440 pixels. Screenshots inspected.
- Full authenticated desktop/mobile browser suite: 18 passed. Updated stale reaction
  selectors and measured post spacing from the composer, retaining its compact-height
  check while accounting for the intentional preview cards above it. A one-line
  reaction-button accessible-name correction is covered by a new regression test.
- Migration and supabase/tests/weekly_challenge_schedule.sql passed in an isolated
  database restored from the local Supabase schema plus nonpersonal plan definitions.
  Tests cover disabled reads, admin enablement, seed idempotency, drafts, server time,
  Manila dates, member write denial, cross-tenant reads/writes, and disablement.
- Production build and bundle budget passed. Lint has zero errors and five existing
  hook-dependency warnings in unrelated logic. No production migration or deployment.
- Implementation uses a dedicated CSS file; pre-existing Bible edits remain intact.
- User review is the next checkpoint. Do not advance to Step 3 without a command.

## Step 3 — Complete through the feed
Depends on Step 2.
- [x] 3a: Add transactional completion and read metadata, uniqueness/idempotency,
  required-content validation and authorized photo finalization/cleanup. SQL/service
  tests cover cross-tenant/member/audience violations and concurrent retry.
- [x] 3b: Attach challenge context to existing composer; choose participating Circle,
  default audience, show prompt and Share & complete challenge. Test cancel/failure,
  required captions/photos, audience selection and existing ordinary-post behavior.
- [x] 3c: Render clickable tag across feed projections and submission detail; completed
  CTA opens existing post. Test feed/profile/saved/item consistency and private access.
- [x] 3d: Wire edit/delete/photo removal/moderation/restore lifecycle. Test no duplicate
  awards, no invalid photo mission, and personal hides preserving completion.
Checkpoint: complete one mission end to end; failure/retry/delete and restore checks
pass; build remains green; user review.

### Step 3 evidence — December 20, 2026
- Complete challenge opens a dedicated sharing route using the existing composer.
  The attached challenge is visible, body starts empty, and eligible participating
  Circles come from the server. Sharing defaults to that Circle; organization-wide
  sharing is an explicit audience choice. Cancellation does not create completion.
- One authenticated transaction creates post, photo metadata, and owner completion.
  Server checks release/feature state, active membership, body, photo requirements,
  storage ownership/namespace/age/type/size, and display metadata. Completion derives
  achievement eligibility; profile badge displays remain Step 4.
- Advisory locking plus uniqueness serializes repeated/concurrent submissions.
  Two independent database requests returned the same feed item with one completion.
- Drafts and uploaded objects are retained on ambiguous publish errors; a retry
  reuses uploads. Abandoned challenge uploads become maintenance candidates after
  48 hours; finalization accepts objects less than 24 hours old. The server-only
  cleanup script removes at most 100 unreferenced objects per run. Scheduling and
  production enablement remain release work in Step 7.
- Required body/photo constraints survive direct database edits. Deleting a post
  cascades completion; moderator hide/restore suspends/reactivates derived eligibility.
  A restrictive storage policy blocks deletion of referenced challenge media.
- Challenge metadata flows through the shared v2 feed projection used by profiles,
  searches, saved posts and item detail. Context responses include only authorized
  stories. Moving Circles preserves stored completion without exposing old private
  content; personal hiding preserves completion and can be undone from the challenge.
- Demo submissions persist within session storage, including optimized photo previews,
  edits, saves, hiding and deletion; no database writes are performed in demo mode.
- Full unit suite: 280 passed. Authenticated Playwright suite: 20 passed across desktop
  and mobile. Includes empty composer, cancellation, photo submission, reload, profile
  activity, saved posts, personal hide/unhide, editing, last-photo protection and delete.
  Challenge composer passes axe and 320px overflow checks; screenshots inspected.
- Both SQL suites passed after all migrations were applied to a fresh isolated copy
  of the local schema with only nonpersonal subscription-plan seed data. Production
  database and deployed app were not changed. Temporary task database was removed.
- Production build, bundle budget and changed-file lint pass. Full lint retains the
  same five existing hook-dependency warnings. User review is the next checkpoint;
  do not advance to Step 4 without a command.


## Step 4 — Profile achievements
Depends on Step 3.
- [x] 4a: Extend authorized profile read and render Achievements tab, badges, dates and
  earned/released summary; unearned vs future states. Verify private-post boundaries.
- [x] 4b: Add completion celebration, achievement navigation and reduced motion.
  Verify close/focus, persisted reload/cross-session data and deletion/moderation updates.
Checkpoint: reference-aligned profile and celebration work on desktop/mobile; focused
checks/build pass; user review. Keep leadership/Discipleship behavior unchanged.

## Step 5 — Shared progress
Depends on Step 3 and Step 4.
- [x] 5a: Add authorized distinct-member Circle aggregates and visible response listing.
  Test one-per-person, multi-Circle attribution, membership changes and catch-up.
- [x] 5b: Render My journey, Our Circle this week and detail progress; refresh after
  mutation. Verify real counts, dynamic denominator and empty/error/private states.
Checkpoint: counts agree across card/detail/profile after deletion and moderation;
focused checks/build pass; user review.

## Step 6 — Gathering icebreaker
Depends on Steps 2 and 5.
- [x] 6a: Persist/backfill appropriate gathering association using Manila scheduled date.
  Test unscheduled periods, rescheduled future meetings and retained historical links.
- [x] 6b: Render gathering challenge panel, icebreaker and permitted Circle responses.
  Verify multi-gathering reuse, restricted viewers, empty states and mobile presentation.
Checkpoint: gathering opens correct challenge/responses; focused checks/build pass;
user review.

## Step 7 — Release preparation
Depends on Steps 2–6.
- [x] Audit responsive layouts, keyboard/focus, contrast, reduced motion and UI fidelity.
- [x] Run relevant automated end-to-end flow, full tests/build, SQL migration and
  authorization checks in a safe database; report any blockers without suppressions.
- [x] Document migration/seed order, feature enablement, upload cleanup and rollback.
- [x] Confirm December 21 launch remains viable; revise dates only with user direction.
- [x] Present concrete release evidence and enablement/deployment instructions.
Checkpoint: user has authorized commit, push and deployment. Complete rollout and
record production verification before marking the release achieved.

## Implementation notes
Each subtask is a focused slice; inspect current files before selecting exact edits.
Likely areas: supabase/migrations and tests, src/types.ts, src/services, HomePage,
AppShell/routes, FeedComposer/FeedCard, CommunityPages, GatheringDetailPage, demo data.
Avoid broad shared-file refactors. Run targeted checks per slice, full verification
at release. Existing unrelated Bible edits must remain intact.

## Release completion — December 21, 2026

Steps 4–7 completed under the user's instruction to continue through deployment.
Profile badges and celebration, personal/Circle progress, persistent gathering
links/icebreakers, and hourly abandoned-upload maintenance are live for ELGC Barracks.
287 tests and all 32 browser tests pass; database/privacy/lifecycle suites and quiet
backfill are verified. Release `v0.2.0` source `34f2e11` is pushed to main, deployed
as Worker `873b0b78-d189-42b9-9adc-1a02d1c9f396`, and checked in production.
See docs/weekly-challenges-release.md for evidence and rollback instructions.
