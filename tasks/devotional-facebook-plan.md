# Daily Facebook devotional publishing

Approved scope: use the existing Worker, Sanity content, message formatter, and
public preview; publish at 06:00 Asia/Manila; default category Worship; skip
ambiguous matches; retain cleanup; stay on Free; do not publish or enable live.

## Delivery checklist

- [x] Reuse published exact-date queries and the clipboard formatter; extract a shared URL helper.
- [x] Add the SQLite-backed Durable Object with atomic Page/date claims and sanitized result logs.
- [x] Handle absent/ambiguous content and uncertain external outcomes without blind retries.
- [x] Add an independent daily trigger, disabled by default, and preserve hourly cleanup.
- [x] Add authenticated dry-run/manual commands with explicit target confirmation.
- [x] Document credentials, free-tier limits, deployment, testing, activation, and recovery.
- [x] Run the full test suite, typecheck, lint, and production build.
- [x] Complete local workerd persistence verification and final code review.

## Verification criteria

- Shared formatter output and both copy buttons retain their existing contract.
- Concurrent calls and runtime restarts cannot bypass a successful/pending claim.
- Dry runs never call Meta or write a publication claim.
- Multiple category/date matches skip with a warning; missing content skips.
- Authentication and explicit Page confirmation precede any manual publish.
- Free-tier-compatible SQLite migration; no new dependencies or Sanity models.
- No deployment, real Meta POST, or automatic enablement during implementation.

## Follow-up: first comment

- [x] Add one fixed comment with the devotional URL and user-supplied Instagram/TikTok URLs.
- [x] Preview the comment in dry runs; keep both activation flags false.
- [x] Claim comments durably; preserve post success if a comment fails; block blind retries.
- [x] Add tests for preview, successful/failed comments, concurrency, final-write failures, and invalid URLs.
- [x] Document permission dependencies, configuration, and manual recovery.

## Approved production activation — December 24, 2026

- [x] Verify the deleted test is absent from Meta's published-post listing.
- [x] Archive and clear only the December 24 claim for the exact old post/attempt.
- [x] Enable daily Worship publishing and one follow-up comment with operator approval.
- [x] Verify production dry run: `ready`, `commentEnabled=true`, no active date claim.
- [x] Keep both cron expressions unchanged; no immediate publication or comment.
- [x] Run the full suite, production build/typecheck, and lint.
- [x] Remove the temporary reset credential after live verification; verify it returns HTTP 401.

## Operational limits

Network requests and local fixtures can verify functional behavior; current
account-wide quota headroom and deployed CPU metrics require a disabled deployment
and dashboard checks before activation. See the linked official limits in
`docs/facebook-devotional-publishing.md`. Existing unrelated plan files are retained.
