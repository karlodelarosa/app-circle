# Circles rewards — implementation contract

This document covers level milestones and private personal rewards. The spendable-point shop and physical handover flow are documented in [Circles reward shop](reward-shop.md).

Organization administrators manage reward rules in Circles → Rewards in Ministry Lens. Members manage private, self-chosen rewards in the companion Circles app. Both use the shared Supabase database and existing activity-derived level progression.

## Behavior

- A rule has a title, optional description, and either a repeating interval or a specific configured level milestone.
- Personal intervals start at the member's current level. Organization intervals start at level 1; the preview names the actual target levels.
- Organization and personal rewards stack. Every crossed eligible level earns a separate entry, even when progress skips levels.
- New or edited rules apply to future progress. Saving an edit settles earned entries first, then starts a new schedule. Pausing does not revoke earned entries; resuming starts from current progress.
- Earned entries snapshot the reward text and can be marked enjoyed once. Falling and regaining a level cannot duplicate a reward.
- Admins can toggle levels/rewards and personal reward creation, and manage organization rules. Personal rewards remain private even from administrators.
- Targets must exist in the organization's current level ladder. The initial ladder ends at level 6; no imaginary level-20 target is offered.

## Boundaries and verification

Use existing React components and authenticated Supabase RPCs. Never accept a client-supplied member identity or level. Scope every operation to its organization and validate content and targets in SQL. No new package dependencies, external purchasing, fulfillment, or public reward leaderboard.

Admin source: `app/(protected)/circles/_components/`; data helpers and focused Vitest tests: `lib/supabase/circles-rewards*`. Member source: companion `circles/src/components/` and `circles/src/services/`. Shared migration and rollback-based integration tests live in `supabase/` and are mirrored to the companion repository.

Verify with `npx vitest run --config vitest.unit.config.ts`, `npx tsc --noEmit`, scoped ESLint, the SQL integration test on a migrated test database, and browser interaction checks through Storybook. The companion app uses `npm test -- --run`, `npm run typecheck`, and scoped ESLint. Deployment and permanent shared-database application are separate release steps.

## Shared schema and rollout

The Bible-highlights (`20261219010000`), challenge-completion (`20261220010000`), and member-growth (`20261231020000`) migrations are exact copies from the Circles repository. They are dependencies of the existing level calculation and now also live in this repository so a fresh database has a complete migration history. Do not replay those versions on a shared database where Circles already recorded them.

Apply `20270101020000_circle_reward_rules.sql` once to the shared database before deploying either updated app. Both repositories contain the identical migration. It preserves existing recognition milestones, adds private rule and earned-reward storage, and retains the original member-growth response for older Circles clients. Admin loading initializes the default ladder for a new organization, without enabling the feature. Settings changes do not restore reward placeholders over customized rules.

Main RPCs: `get_managed_circle_rewards` (admin configuration), `set_circle_rewards_settings` (admin enablement), `save_circle_reward_rule` (admin organization rules or the authenticated member's personal rules), `get_circle_rewards` (the member's rules and earned history), and `enjoy_circle_reward` (idempotent owner-only claim). All identities, current levels and eligibility are resolved in SQL. Reading a member's rewards settles newly crossed targets; updates settle the previous rule before applying edits. Rules snapshot each active member’s actual level when saved, and newly linked or reactivated accounts initialize their own baseline. Late-recorded attendance or other older activity can therefore earn a newly gained level without being mistaken for progress that existed before setup. The ledger remembers the highest observed level, so a level decrease neither revokes a reward nor presents already-earned targets as upcoming.

Verification on January 1, 2027: the rollback-based reward SQL suite (including late-recorded activity) and the existing Circles member-growth SQL regression suite passed on local Supabase. Admin and member setup flows were exercised in Chromium, including mobile layouts, pausing and resuming; the member rewards region had no axe violations. Both application builds and the member bundle budget passed. No production migration or deployment was performed.

Final automated checks: 159 Ministry Lens unit tests, the Chromium admin setup story, and 489 Circles tests with coverage all passed. Circles coverage stayed above all configured thresholds. Scoped ESLint and TypeScript checks passed in both repositories.
