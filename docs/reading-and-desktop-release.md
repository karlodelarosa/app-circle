# Circles 0.4.0 — reading and desktop navigation

Release date: December 22, 2026 (Asia/Manila).

This release makes published devotional reading available without sign-in,
refreshes devotional sharing metadata, adds public-domain BSB and ASV Bible
readings and highlights, and collapses mobile devotional section shortcuts.
On desktop the global header is transparent, borderless and out of the document
flow, with notifications and account controls retained at the top right. Mobile
header and bottom navigation retain their existing layout and behavior.

## Release preparation

- Use the clean `codex/desktop-header-release` checkout. The separate uncommitted
  devotional-landing edit in the original workspace is excluded.
- Migration history reconciles; the only pending migration was
  `20261222010000_english_bible_translations.sql`. It was dry-run, applied, and
  checked through read-only production queries. Its RPC retains an empty search
  path, member-only execution, existing authorization and historical NIV data.
- Synthetic SQL fixture tests are intended for staging, and were not run against
  production. No test feed posts or users were published to the live community.
- The repository quality gate passes: 331 tests, unchanged coverage thresholds,
  type checking, production build and bundle budget. Lint retains five existing
  warnings; dependency audits report zero vulnerabilities.
- Desktop controls were checked on 15 pages at 1024, 1280 and 1536 pixels,
  including dropdown interaction and click-through space after scrolling.
- All 45 applicable browser tests pass. One desktop-only case is intentionally
  omitted from the mobile project. Three parallel-run loading timeouts passed on
  a serial retry without code changes.
- Push the release branch,
  production branch and `v0.4.0` tag without force.
- Build with the established production environment and deploy the Worker/static
  assets. No Edge Function changes require deployment in this release.
- After deployment, check health, the public devotional page and initial sharing
  metadata, published assets, public submission health and anonymous write denial.

## Rollback

The pre-release Worker version is `9fae6dfb-d993-42e9-ada3-3cf514555f8c`.
If health, public reading, authentication or existing member navigation regress,
roll back to that Worker version and verify `/healthz` and the affected route.
The additive translation migration may remain: it preserves existing editions,
rows, policies and permissions and is compatible with the previous frontend.
