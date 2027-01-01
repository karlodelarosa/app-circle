# Circles UI/UX Design Guide

Source: [Circles UI/UX Design Guide](https://chatgpt.com/space/page_6c81658cd82c8191965bbdea4130b579). This repository copy preserves the supplied guide's design direction and proposals; the local PNG references below are the three images supplied with this task.

## Applying this guide in this repository

Read this guide and the relevant visual references before UI/UX or frontend design work. Inspect existing production components, theme tokens, typography, and layout patterns to verify implementation details before introducing new ones. Reuse established styling across the application. Do not blindly introduce colors, fonts, components, or dependencies from a concept image or proposed value.

This guide establishes a persistent design standard. Its examples and proposed workflows do not authorize screen redesigns, feature additions, permission changes, or business-rule changes. Preserve existing functionality, permissions, and business logic during any separately requested design work. Avoid generic AI-generated aesthetics, excessive cards, and unnecessary decoration; prioritize functional navigation and clear visual hierarchy.

### Implementation sources to inspect

These are repository inspection starting points, not a frozen inventory. Recheck them when implementing a change:

- [Theme configuration](../tailwind.config.js): existing semantic colors include parchment, paper, ink, olive, sage, line, and muted. The configured display family is Newsreader with Georgia/serif fallbacks; the sans family is Instrument Sans with system fallbacks. These differ from some proposed values below.
- [Shared styles](../src/styles.css): base typography, buttons, fields, headings, tab treatments, panels, responsive rules, and modal styling.
- [AppShell](../src/components/AppShell.tsx) and [RouteExperience](../src/components/RouteExperience.tsx): navigation and route layout patterns.
- [ProfileOverview](../src/components/ProfileOverview.tsx), [ProfileAchievements](../src/components/ProfileAchievements.tsx), and [profile styles](../src/components/profile.css): existing profile composition and achievement presentation.
- [WeeklyChallengeCard](../src/components/WeeklyChallengeCard.tsx) and [challenge styles](../src/components/weekly-challenges.css): current challenge and badge patterns.
- [Modal](../src/components/Modal.tsx) and [FeedComposer](../src/components/FeedComposer.tsx): existing interaction and control patterns.
- [Weekly challenges specification](../SPEC-weekly-challenges.md): verify existing XP and permission behavior before applying visual proposals. Where the reward implementation is available, also inspect its `docs/rewards.md` and `docs/reward-shop.md` contracts for eligibility and redemption rules; those documents are not yet present on this branch.

The administration guidance also discusses Ministry Lens / SheepCount, the companion administration application referenced in existing reward documentation. Inspect that application's actual components and configured theme when working there; proposed component names below do not imply those components exist in this repository.

The source's organization-chart reference to an earlier five-department proposal does not define department names or authoritative reporting relationships. Verify the actual organization structure before implementing it.

---

**Version 1.0 · January 2, 2027 · Living product design reference**

Circles should feel like a welcoming community built around belonging, participation and growth—not a transactional dashboard or a generic game. Every screen must help someone understand where they are, what matters now and what they can do next. This guide records the December redesign direction and proposes implementation standards for future screens.

## 1. Design direction

- Member-facing experience: warm ivory surfaces, muted olive and sage, restrained gold for earned distinctions, charcoal text, editorial serif display headings and legible sans-serif UI text. Use natural imagery (leaves, light, books) sparingly, primarily on profile covers and progress cards.

- Administration: retain the existing compact, predominantly white application shell, subtle gray borders, charcoal/navy text and configured theme accent. Share spacing, typography roles, controls and interaction patterns with the member experience; do not force decorative member cards into admin tables.

- Avoid excessive pills, gradients, glass effects, oversized icons, repetitive cards and ornamental dashboards. A simple screen must still look like Circles through consistent typography, spacing, borders and controls.

Proposed starting tokens (not measured production values): ivory #F8F6EF, olive #50583B, sage #DCE1D7, gold #B88A42, ink #292C26, muted #686B63, border #E4E2D9. Use the existing theme tokens where available and validate contrast before adoption. Suggested spacing scale: 4, 8, 12, 16, 24, 32 px; card radius 12–16 px; controls 8–10 px. Reserve fully rounded shapes for avatars, status chips and compact icon actions.

## 2. Navigation and route organization

**One route, one coherent purpose; one active tab, one primary workflow.** Place sibling tabs directly below the route header. Do not stack unrelated modules vertically or force them into equal-width columns merely to fill space. Keep the route title and truly global actions stable; change statistics, filters, content and primary actions with the active tab.

- Circles administration: Accounts | Organization Challenges. Keep Open Circles as a global action. Accounts owns account search, status, membership and account actions; Organization Challenges owns scheduling, publishing and participation. Add future Rewards, Achievements or Settings tabs only when their workflows exist.

- Organization Challenges: All Challenges | Published | Scheduled | Drafts as secondary filters or tabs. Provide weekly ordering, schedule, draft/publish, preview, participation and submission review, duplicate, reschedule and archive. Default to a useful current-week or all-challenges view, not an empty creation dashboard.

- Personal profile: Posts | Achievements | Rewards | Activity Log. Place this navigation below the weekly challenge summary; achievements precede logs. Keep Posts as the natural community default.

- Personal rewards & milestones: separate the reward catalog/configuration and milestone rules into dedicated tabs if their tasks are independent; use one full-width active workspace, not a forced split. Proposed labels: Rewards | Milestones.

Implementation: persist selected admin tabs in a route query parameter; support direct links, browser back/forward and refresh. Use a visible underline or existing active-tab treatment, keyboard navigation, accessible selected state and horizontal scrolling on narrow screens. Avoid duplicate back/title navigation.

## 3. Organization chart and leadership

The Org Chart tab is a structural view, not a member directory. Prioritize reporting relationships, department boundaries and leadership responsibilities.

- Top: Head Pastor role (show Unassigned when vacant). Next: the five peer departments in the earlier proposal, at equal hierarchy level; then department heads, sub-departments and teams. Do not invent department names or reporting relationships.

- Node anatomy: role or department name, assigned leader if relevant, compact member count, vacancy/status and expand affordance. Keep ordinary member names collapsed by default.

- Clicking a node opens a detail drawer or expands its branch to show members and related actions. Keep the chart position when closing details. Offer a dedicated directory view for searching people.

- Desktop: centered root, clear connector lines and aligned sibling nodes; allow pan/zoom or controlled horizontal overflow for wide branches. Mobile: indented expandable hierarchy with visible parent-child relationships rather than a squeezed desktop chart. Preserve access to all branches and unassigned roles.

## 4. Responsive layouts

Desktop admin: existing sidebar and header, route title/actions, full-width tabs, then contextual toolbar and content. Use tables for dense records, cards for genuinely distinct summaries and drawers for contextual inspection. Avoid giant summary blocks that push the actual work below the fold.

Desktop member profile: centered readable content area; cover and identity span the profile width. Use a wider feed with a supporting rail only if it preserves the intended reading order and adds useful context. Do not duplicate progress or rewards in both columns.

Mobile member profile: single-column sequence: cover → identity → level/XP → milestone reward → achievements → weekly challenge → profile tabs → composer/feed or selected tab. Keep the cover shallow, controls compact and the challenge actionable. Test at 320, 375, 393 and 430 CSS px, plus tablet and desktop. These widths are proposed QA targets, not existing breakpoints.

Mobile admin: collapse the sidebar into existing navigation, keep title and primary action accessible, scroll tabs independently, convert dense tables into readable rows or allow explicit horizontal table scrolling. Use full-screen sheets for complex forms and drawers for short details. Avoid page-level horizontal overflow.

## 5. Profile and gamification

**Growth is the focus; points are feedback, not the purpose.** The system should encourage meaningful community participation without implying that XP measures spiritual maturity, faith or personal worth. The reference screenshots are design concepts, not confirmed reward rules.

### Profile identity and level card

Use a shallow photographic cover with overlapping circular avatar, name in serif display type, compact role/community chips, bio and membership date. Keep Edit profile a secondary outlined action. Below identity, show one level card: Level 3, Growing Together, 480 / 600 XP, Level 4 target and a restrained olive progress bar. This example represents 80% progress. Use the image on the right without compromising text contrast. Do not add redundant progress rings or competing metrics.

### Milestone rewards

Use the compact horizontal strip from the reference: Milestone Rewards label, gift icon, Next Reward, Level 4, short unlock hint and arrow. Clicking opens the reward detail or Rewards tab. Distinguish locked, eligible to claim, claimed and unavailable states; show the requirement and a clear claim action only when eligible. Proposed behavior: confirm successful claims and prevent duplicate redemption; do not imply a reward is claimable merely because the preview is visible.

### Badges and achievements

Adopt the preferred hexagonal emblem style from the separate badge screenshot: double-outline silhouette, centered line icon, restrained warm gold or olive earned fill and small completion check. Locked badges use neutral gray outlines/fills and a lock label. The five reference badges are Hello, Circles! (completed), Share Jesus, Into the Word, Find the Leaders and Three Blessings (locked in the example). Use consistent icon stroke, dimensions and baseline; allow two-line labels. Avoid five unrelated badge colors, glossy 3D trophies or oversized cards.

Show a compact achievement preview with View all. The Achievements tab provides the complete collection, requirements and earned dates. Proposed states: locked, in progress, earned; use icon plus text rather than color alone. On mobile use a compact horizontal strip or grid without clipping labels; expose all items via View all.

### Weekly challenge and tasks

Place the weekly challenge after achievements and before profile tabs. The reference shows 0 of 2 Completed, a progress bar, target icon and directional action. Keep it a compact, visually distinct card, not a full dashboard. Opening it should reveal the current tasks, completion criteria, deadline if applicable and next action.

Task rows should show title, short instruction, progress/status and one action. Proposed lifecycle: available → in progress → submitted (when review is required) → completed; show retry or feedback for rejected submissions. Keep completed items visible but subdued. Award XP only according to defined completion rules; avoid duplicate credit. Show empty, loading, error, expired and completed-week states. Keep activity history below the achievement/challenge focus rather than above it.

## 6. Reusable component guidelines

- AppShell / RouteHeader: title, optional description, global action; consistent max width and gutters. TabNav: active key, label, optional count, URL persistence and keyboard support.

- ProfileHeader: cover, avatar, name, roles, bio, joined date, edit permission. LevelCard: level, title, current XP, target XP, next level; accessible progress value and safe handling of missing/zero targets.

- MilestoneRewardStrip: next reward, unlock requirement, state and destination. BadgeTile / AchievementStrip: icon, name, state, requirement, optional earned date, View all.

- WeeklyChallengeCard / TaskRow: time window, completed/total, status, next action and detail link. ProgressBar: value, maximum, accessible label and shared track/fill tokens.

- OrgNode / OrgTree / MemberDrawer: role, leader, count, vacancy, children and disclosure state; render members on demand.

- DataTable / FilterBar: search, filters, sorting, pagination, contextual row actions and permission-aware empty states. FormDialog: clear title, conventional labeled fields, inline errors, cancel and primary submit in footer; preserve valid field structure when restyling.

- FeedComposer: visible Share something with your community prompt, avatar and media action; open a focused composer only on interaction. Use existing app controls rather than an oversized expanded input.

Component contract: define default, hover, focus, disabled, loading, empty, error and success states where relevant. Use consistent icon family and semantic theme tokens. Aim for 44 px mobile touch targets, visible keyboard focus, WCAG AA text contrast, reduced-motion support and meaningful labels. Never rely on color alone for status.

## 7. Redesign checklist

- [ ] Identify the screen's primary user, job and next action.

- [ ] Inventory current routes, fields, permissions and working actions before changing layout.

- [ ] Separate independent workflows into route-level tabs; remove forced equal columns and redundant navigation.

- [ ] Establish hierarchy: title, primary action, key context, working content, secondary details.

- [ ] Match existing shell, theme, type roles, spacing, borders, icon style and control patterns.

- [ ] For org charts, verify reporting structure first and hide ordinary member lists until requested.

- [ ] For profiles, verify identity → level → rewards → achievements → challenge → tabs order.

- [ ] Make each reward, badge and task state meaningful and actionable; confirm actual business rules with product owner.

- [ ] Test desktop and mobile, long names, many tabs, empty lists, loading, errors, permissions and keyboard navigation.

- [ ] Verify deep links, refresh/back behavior, submission feedback and no duplicate XP or claims.

- [ ] Compare with reference screenshots and review with product owner before merging; record deviations and reasons.

## 8. Source references and open decisions

Conversation references: Redesign App Circle (Dec 31, 2026)—combined profile, preferred badge treatment, non-generic gamification and challenge-before-tabs order; Redesign Detail Page (Dec 29, 2026)—org chart hierarchy and progressive disclosure, independent tabs; Relayout With Tabs (Jan 1, 2027)—separate workflows and actionable challenge management. Based on retrieved conversation decisions and summaries, not a complete transcript audit.

Screenshot 2026-12-31 at 1.16.15 AM.webp — profile identity, natural cover, serif name, role chips, level card and XP. Its earlier tab placement is superseded by the later challenge-before-tabs direction.

![Profile identity, natural cover, and level progress concept](references/ui-ux/profile-identity-and-level-card.png)

Screenshot 2026-12-31 at 1.17.21 AM.webp — preferred hexagonal badge styling and completed/locked states.

![Preferred hexagonal badges with completed and locked states](references/ui-ux/hexagonal-achievement-badges.png)

Screenshot 2026-12-31 at 1.16.32 AM.webp — milestone reward strip, achievement preview, weekly challenge, profile tabs and community composer.

![Milestone rewards, achievements, weekly challenge, and profile tabs concept](references/ui-ux/profile-rewards-challenge-and-tabs.png)

Open decisions: exact production typography and color tokens; actual breakpoint system; XP earning thresholds and level names; reward inventory and redemption policy; challenge verification and review permissions; authoritative org structure and department names. Treat the suggested values and component contracts in this guide as proposals until verified against the implementation.
