# Circles reward shop

## Profile layout — January 2, 2027

The profile's Rewards section now separates **Shop** and **Milestones** into URL-linked views. Existing `?tab=rewards` links open Shop; `?tab=rewards&rewards=milestones` opens Milestones, including the profile's milestone shortcut. Refresh and browser back/forward retain the selected view. Owner-only access remains unchanged.

Catalog items use full-width rows with compact images, requirements, and the existing request action. Empty request and milestone states use plain explanatory text rather than separate bordered cards. The level summary uses the existing paper/olive theme and profile foliage asset, with a smaller desktop profile summary. The foliage reuses an existing asset instead of introducing the reference concept's book image; profile section order and hexagonal achievements remain consistent with the design guide.

Validation: 501 unit/component/service tests passed, as did 22 desktop/mobile community browser tests, type checking, production build, and the bundle budget. Reward views were checked at 320, 375, 393, 430, 768, and 1440 CSS px, including keyboard navigation, refresh/back/forward, request/cancellation, long personal reward titles, and owner-only visibility. Profile accessibility scans passed for both views at mobile and desktop sizes. Lint has no errors and retains five existing hook warnings outside these changes. No services, database rules, migrations, or dependencies changed. Product-owner visual review and deployment remain separate steps.

## Objective and agreed behavior

Ministry Lens administrators manage a tiered catalog of real rewards. Circles members earn spendable points independently from XP, reserve one item at a time, and collect it from an administrator. XP and levels never decrease from purchases. Personal, self-chosen reward rules remain separate.

Requests move from Requested → Ready for pickup → Redeemed. Redeemed requires an administrator's explicit handover confirmation and records the staff identity and timestamp. Members cannot mark physical rewards redeemed. Members can cancel their own Requested items; administrators can cancel Requested or Ready items with a reason. Cancellation refunds points and returns stock once. Redeemed and Cancelled are terminal.

Point spending, stock reservation, and request creation happen in one database transaction. A client-generated request key makes retries safe. Cancellation and handover are idempotent. Each request snapshots the reward name, tier, image, and price. Catalog edits never rewrite requests. Stock edits use a version check to avoid overwriting reservations made while an edit form was open.

## Confirmed initial policy

- Active membership in an active cell group is required for earning and spending. Admins can configure these requirements separately.
- Point amounts initially match the existing activity XP awards and can be edited by admins. Existing weekly activity limits continue to apply.
- Only activity within enabled earning periods counts; historical XP is not converted to points. Rate changes apply forward and preserve earlier awards.
- Points do not expire. Leaving a group preserves the balance, history, and already reserved items. Earning eligibility is recorded over time so a later membership change cannot grant points for an ineligible period.
- The catalog starts empty, items start unpublished with zero stock, and the shop starts disabled. An admin opens it after configuring tiers, stock and point prices.
- Administrators confirm handover in the first version. Pickup codes identify requests; they do not replace authorization.

## Scope and implementation order

1. Typed catalog contract, boundary validation and admin item/tier forms.
2. Shared schema and rollback-based tests for point earning, reservations, cancellation and handover.
3. Admin catalog, earning settings, and redemption queue in Circles → Rewards.
4. Member wallet, tiered shop, confirmation, pickup code, and history in the Circles profile Rewards section.
5. Regression, browser, accessibility and production-build verification.

No real payments, public point rankings, cart, delivery addresses or automatic item fulfillment. Photos use optional public HTTPS image URLs. Each request is for one item. Existing level recognition and personal treats retain their own history.

## Verification and release

Use Vitest and TypeScript in both repositories, scoped ESLint, the local Supabase SQL suites, Storybook/Chromium admin interactions, and member browser interactions. Both repositories carry identical shared migrations and SQL tests. Apply the new migration once before deploying both apps. The user subsequently authorized the production rollout, which is recorded below.

## Shared database contract

Apply `20270101030000_circle_reward_shop.sql` once, after `20270101020000_circle_reward_rules.sql`. The migration, rollback SQL suite and isolated concurrency test are mirrored in both repositories. Both reward migrations have now been applied to the shared production database; the deployed application versions are recorded below.

`get_managed_circle_reward_shop` returns settings, tiers, catalog and the latest matching redemption queue. Admin search covers the full queue by pickup code, item name or member name, returning at most 200 records with open requests first. `save_circle_shop_tier` and `save_circle_shop_item` manage the catalog; item updates require the version originally loaded. `set_circle_reward_shop_settings` records forward-only earning periods and immutable point rates for each period. Opening the shop also enables existing profile levels. The shop then has its own enablement setting, separate from the profile-level/milestone toggle.

`get_circle_reward_shop` returns only the authenticated member's balance, reserved total, available catalog, recent requests and recent point transactions. `request_circle_shop_item` calculates eligibility and price on the server, awards any newly eligible points, locks the wallet and item, and atomically reserves one unit and deducts the point price. A repeated request key returns the original request, including after a transient response failure. It cannot be reused for a different item.

`update_circle_shop_redemption` allows only the owner to cancel a Requested item. Admins can mark a Requested item Ready, explicitly confirm a Ready item as Redeemed, or cancel either open state with a reason. Stock and refund changes use the same transaction and locking order as requests. Status events retain the actor and timestamp. A request that is already Redeemed or Cancelled cannot change to another state.

Points reuse the canonical activity calculation and weekly caps. Earning periods preserve rate changes and paused intervals, and membership periods preserve eligibility through group changes. Point awards have unique slot and source keys, preventing duplicate credit from repeated reads, deleted/replaced posts or shifted activity ordering. Earned points are not clawed back when activity is subsequently removed. The catalog and tier snapshots in existing requests are immutable.

Membership history is maintained through changes to group membership, group status and leadership. Existing Circles account-offboarding rules remain in effect: leaving the last group can disable an account. Stored balances and receipts are preserved; normal account access requirements still apply when viewing them. Account restoration does not convert activity from an ineligible period into points.

## Verification performed

- 167 Ministry Lens tests and 500 Circles tests passed; Circles coverage remained above every configured threshold.
- TypeScript and scoped ESLint passed in both repositories.
- Chromium exercised admin item creation and handover confirmation, plus member reservation and cancellation. There were no page errors or axe violations in the shop/catalog/dialog regions. Layout checks passed at widths 320, 768, 1024 and 1440 pixels.
- The rollback SQL suite passed against local Supabase, covering ownership, cross-organization isolation, no historical-XP conversion, one-time earning, tier eligibility, reservation retries, exact refunds, stale stock edits, immutable request snapshots, confirmed handover, audit records and membership changes.
- `python3 supabase/tests/circle_reward_shop_concurrency.py` passed last-item races, concurrent duplicate requests, concurrent refunds and repeated handover confirmation. It copies the local schema and public plan definitions to a uniquely named test database, exercises competing authenticated transactions, and removes only that owned test database afterward. It requires the local Supabase Docker container; override its name with `CIRCLES_TEST_CONTAINER` if needed.

Recent member views return up to 200 requests and 100 point transactions. Older rows remain in the database; admin request search spans the complete request history. Point expiry, real payments, designated redemption workers and delivery are outside this first version.

Both production builds and the Circles bundle-size budget passed. No new package dependencies were added.

## Production release record

Released to the shared production project `qrmpogczieanpahxxxkc` and both Cloudflare Workers with the user’s explicit deployment authorization.

| Application                | Source revision | Live Worker version                    | Previous version for rollback          |
| -------------------------- | --------------- | -------------------------------------- | -------------------------------------- |
| Ministry Lens / SheepCount | `9327239`       | `4c0ffdae-5839-4e07-9f22-2647b848619b` | `dc5ac2c8-4cc5-4fba-8b58-8ac40a660b5d` |
| Circles                    | `4bdf3e0`       | `7f13db15-632c-4e61-b8ee-5c59c4217f3c` | `c1867d61-fda2-4e54-8745-d923125d5250` |

- Applied `20270101020000` and `20270101030000` once. Both repositories now reconcile all 123 applied migration versions. Missing copies of older, already-applied migrations were imported from the companion repository without rewriting production history or replaying old SQL.
- Private custom-format backup includes application, auth, storage and migration schemas/data plus original access controls. Backup identifier: `20270101-1798818363985109000`. Its archive was validated and restored to an isolated local database. All three database suites passed after applying the two pending migrations to that restored copy; checked counts remained 2 organizations, 117 people, 10 accounts and 7 Circles accounts. The temporary restored database was removed after verification.
- Release operator used the account owner’s authenticated Supabase and Cloudflare sessions; provider deployment audit records retain the identity. Detailed evidence and the private backup are kept outside both repositories.
- Live authenticated database-context checks passed for 2 organization admins and 7 active Circles accounts. These checks rolled back their temporary default settings and zero-balance wallets. Members were denied administration access.
- All 9 shop tables have RLS, authenticated members have no direct table access, and private helpers are not callable by members. Anonymous shop reads/admin reads/requests return HTTP 401 with permission-denied code `42501`.
- Both Worker deployments are active at 100%. Deployed reward asset hashes match the release builds; both live sign-in pages rendered without JavaScript exceptions. Ministry Lens protects `/circles` with its sign-in redirect. Circles `/healthz` returns HTTP 200 and database `ok`; the final check reported 129 ms database latency.
- Circles’ four existing Edge Functions were deployed by the standard release command, and the public-submission CORS smoke check passed. Runtime dependency audits found zero vulnerabilities in both apps.
- The production shop remains closed with no physical catalog items or redemption requests. Admins configure it through Circles → Rewards → Reward shop. No real purchase, handover, test post or fake redemption was created during verification.

### Rollback

Close the affected organization’s shop through its validated settings control if new reservations need to stop; existing balances and requests are preserved. Restore the preceding Worker version from the appropriate repository:

```sh
# Ministry Lens / SheepCount
npx wrangler rollback dc5ac2c8-4cc5-4fba-8b58-8ac40a660b5d --yes

# Circles
npx wrangler rollback c1867d61-fda2-4e54-8745-d923125d5250 --yes
```

Keep the additive database schema and recorded migration versions during an application rollback. Do not drop reward tables or erase earned points/redemption history. Recheck health, sign-in, protected-route behavior and RPC permission denial after a rollback.
