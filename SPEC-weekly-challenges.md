# Weekly Challenges — V1

Status: V1 released December 21, 2026, for ELGC Barracks.
Created: December 19, 2026. Step 1 records the plan approved in chat.
Progress: Step 2 schedule/viewing verified December 19, 2026; Step 3 feed completion
verified December 20, 2026. Steps 4–6 (profile achievements, shared progress and gathering integration) are
implemented and verified December 21, 2026. The user has authorized continuing
through release, commit, push and deployment.

## Objective
Give Circle members a weekly activity they can share in the existing feed, earn a
profile achievement for, and revisit as an icebreaker at their gathering. Leaders
need not create weekly content. Launch with five challenges from the supplied
53-mission list; preserve a straightforward path to adding the rest.

## Capability map and build order

| Module | Responsibility | Depends on |
| --- | --- | --- |
| challenge-schedule | Mission definitions, release dates, viewing, feature availability | Existing organization access |
| challenge-completion | Tagged feed submissions and validated completion lifecycle | challenge-schedule, existing feed |
| challenge-achievements | Profile badges and personal progress | challenge-completion |
| circle-progress | Distinct participant counts and visible responses | challenge-completion |
| gathering-challenges | Gathering association and icebreaker entry point | challenge-schedule, circle-progress |

Build order: schedule → completion → achievements → progress → gathering integration.
These boundaries document the approved feature plan; they do not require separate
services or a generic gamification framework.

## Schedule and content
Organization-wide schedule, Monday 00:00 to the following Monday 00:00 exclusive,
using Asia/Manila. Store instants in UTC and enforce availability on the server.
Week numbers are series numbers, not ISO calendar weeks.

| Week | Inclusive Manila dates | Challenge | Mission | Achievement |
| --- | --- | --- | --- | --- |
| 01 | Dec 21–27, 2026 | Hello, Circles! | Take a selfie and introduce yourself to the Circles community. | Hello, Circles! |
| 02 | Dec 28, 2026–Jan 3, 2027 | Share Jesus | Share Jesus with a friend and post about your experience in Circles. | Faith Shared |
| 03 | Jan 4–10, 2027 | Into the Word | Read John chapter 4 and post your personal reflection. | Into the Word |
| 04 | Jan 11–17, 2027 | Find the Leaders | Find all your Circle leaders and take a selfie with each of them. | Connected to Our Leaders |
| 05 | Jan 18–24, 2027 | Three Blessings | Share three things you are grateful to God for this week. | Grateful Heart |

Week 01 and Week 04 require a photo plus nonempty caption. Other weeks require
nonempty text. Existing four-photo and alt-text requirements remain; Week 04 can
use a member-made collage. Mission completion is self-reported: no face matching,
AI judgment, leader approval, or automatic judgment of testimony quality.
Week 03 links directly to John 4 in the existing Bible reader.

## UI reference
Canonical reference: [weekly-challenges-ui.png](docs/references/weekly-challenges-ui.png).
The image specifies visual direction, not additional behavior or real account data.

- Warm cream paper surfaces, restrained borders/shadows, olive actions, serif
  headings, rounded cards, and muted landscape/photo motifs.
- Home: prominent challenge banner above the composer; week/date, title, mission,
  personal status, Circle count, and View challenge. Preserve existing feed use.
- Desktop sidebar: Challenges entry. Right column: existing Bible card, My journey,
  and Our Circle this week. Mobile adapts within the existing navigation system.
- Challenge detail: back navigation, mission hero, status/count row, mission details,
  hexagonal achievement preview, and a full-width Complete challenge action.
- Feed submission: clickable Weekly Challenge · Week NN · Title tag above content;
  existing photos, comments, reactions, and moderation continue to work.
- Celebration: hexagonal badge, Challenge Completed!, earned title, View achievement,
  Back to feed, accessible close action; motion respects reduced-motion preferences.
- Profile: Achievements tab alongside existing activity. Add a Bible tab only if
  supported independently by existing functionality; the image does not authorize it.
  Show earned badges, dates, progress and subdued unearned badges.
- Gathering: this week's challenge panel, count, View Circle responses, and icebreaker.
- Sample names, counts, dates, photos, carousel dots, and overflow menus in the image
  are illustrative. Do not add a carousel or unsupported menus just to match pixels.
- Use responsive layouts, keyboard access, visible focus, accessible labels,
  readable contrast, and text equivalents for icons/progress/status.

## Member journey
1. Open card → challenge detail → Complete challenge.
2. Open the existing sharing experience with an immutable challenge attachment and
   a helpful prompt. Do not prefill publishable body text.
3. Default audience to the selected participating Circle; allow organization-wide
   sharing explicitly. Show destination and participating Circle before publishing.
4. Share & complete challenge publishes a normal feed post and creates its completion.
5. Only successful finalization shows celebration, updates progress and awards badge.
6. Completed challenges show View my submission; edit rather than complete twice.
7. Clicking a feed challenge tag opens detail and authorized submissions.

## Completion lifecycle and permissions
- One completion per person per organization challenge, enforced in the database.
- Each completion records one participating Circle where the actor is an active
  member. Multi-Circle members choose it before publishing; count in that Circle only.
- Members without a valid participating Circle can view authorized challenge material
  but cannot submit until membership is assigned. Explain this state in the UI.
- Server derives actor/organization authorization and validates mission availability,
  Circle membership, audience, owned media and required content. Client IDs are not trusted.
- Retries and concurrent submits return the existing completion, without duplicate
  posts or awards. Finalize post, photo metadata, challenge linkage and completion in
  one database transaction after uploads; clean up failed/abandoned uploads safely.
- Cancelling, upload failure and publish failure do not award achievements.
- Edit preserves completion while required content remains valid. Photo removal must
  not bypass photo-mission requirements; reject removal of the last required photo.
- Delete submission removes completion and badge, decrements counts, permits resubmission.
- Moderator-hidden submissions suspend completion visibility, counts and achievement;
  restoring reactivates them. Personal hide/mute preferences do not revoke awards.
- Released past challenges permit catch-up, labelled Completed later. Future challenges
  show locked previews. No missed-week punishment or automatic completion on reading.
- Post audiences, profile access and moderation remain enforced. Badge visibility does
  not expose a private post; inaccessible submissions have no accessible preview/link.
- Historical completions stay attributed to the recorded Circle after a member moves.
  Access to private responses is always checked against current permissions.

## Progress and achievements
- Personal summary: active earned completions / released challenges (not all scheduled
  future challenges). Display denominator dynamically; never show mock counts as real.
- Circle weekly summary: distinct valid completers for that challenge and recorded Circle.
  Catch-up contributes to its original challenge, not the current week's tally.
- Profile badges include stable achievement identity, title, earned timestamp and detail.
  Future badges say Locked; released incomplete badges say Not earned, not Locked.
- Derive one challenge achievement from each active completion; avoid an independent
  award table unless implementation proves it necessary for integrity.
- Challenge achievements do not alter Discipleship badges, leadership approval or roles.
- Profile updates and progress persist across devices and refresh after publishing,
  editing, deletion and moderation; authorized viewers see consistent server state.

## Gathering integration
Associate the gathering with the challenge covering its scheduled date in Manila.
Persist the association so historical gatherings retain their challenge. If a future
gathering is rescheduled, recompute its association; completed/past gatherings keep
it unless an administrator intentionally corrects it. Gatherings outside the seeded
schedule omit this panel. Multiple gatherings can use one challenge without duplicate posts.
Show mission, Circle count, authorized responses and one seeded icebreaker per mission.
For Week 01: “Share one thing you learned about someone from their introduction.”
Responses may arrive before or after the meeting; the showcase follows current access rules.

## Data and integration contract
Proposed additive schema, with final names settled in Step 2:
- Challenges: organization, sequence, title, mission, detail prompts, icebreaker,
  start/end instants, photo requirement, badge key/title, publication state.
- Completions: organization, challenge, person, participating Circle, unique feed post,
  completed time; active state follows submission moderation.
- Feed metadata: stable challenge ID, sequence/title and completion context in all
  feed projections, profile activity, saved views and item detail where applicable.
- Gathering: nullable persisted challenge association.
Use organization-scoped feature configuration. Only authorized organization admins
can manage schedule/configuration; no end-user editing UI is required in V1.
RPCs/read policies must keep private bodies/media private even in aggregate views.
Migration applies safely to existing feed data, with no historical awards inferred.

## States and operational behavior
Support loading, empty, unavailable, failed/retry, not-yet-started, current, past,
completed, membership-required and feature-disabled states. After Week 05, retain
history/catch-up and show More challenges coming soon; do not recycle missions.
Seed and rollout must not claim production readiness before database checks pass.
If release slips past December 21, confirm revised launch dates before rollout.

## Acceptance and verification
- Member completes a released challenge through the existing composer, sees a tagged
  feed post, earns exactly one badge and sees persistent personal/Circle progress.
- Cancel/failure/concurrent submit, edit, last-photo removal, delete, moderation and
  restore obey the lifecycle rules without orphaned awards or double counts.
- Midnight Manila boundaries, catch-up, unreleased previews and released denominators
  remain correct independently of browser timezone/clock.
- Tenant isolation, membership, private media and profiles are tested with allowed and
  forbidden actors; no aggregate endpoint leaks inaccessible submission content.
- Gathering showcase uses the right challenge and only authorized responses.
- Demo mode exercises the complete flow without production writes.
- Focused unit/component/service and SQL authorization tests, relevant end-to-end flow,
  production build, and browser responsive/accessibility verification pass before rollout.

## Boundaries and deferred work
The December 21 instruction authorizes completing all remaining steps and deploying.
Step 1 is documentation/reference only. Production deployment is a later explicit action.
V1 excluded points; member levels and XP were later approved on December 31, 2026
(see the member growth section of README.md). There is still no ranking or leaderboard.
No rankings, daily streaks, push reminders, full admin editor, generic badge
engine, additional missions, or growing-tree animation in V1. Add remaining 48 missions
later through the same data contract. Never overwrite unrelated plans or local work.
Success: first submissions, following-week return, meaningful responses, and use at
actual gatherings. Derive initial participation from existing data; do not add a new
analytics vendor or log post bodies for measurement.

## Released V1

All seven implementation steps are complete. Release 0.2.0 is deployed and enabled
for ELGC Barracks; other organizations retain their existing disabled setting.
Production verification and rollback details: docs/weekly-challenges-release.md.
