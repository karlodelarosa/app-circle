# Changelog

## Unreleased

- Save new people entered through Circles to SheepCount's Outreach instead of People: gathering newcomers, QR guest check-in, registered visitors, guest connections and Cell Group signups. Anyone already in People or Outreach is reused, and a possible match asks the leader first. Signups can be placed in a Circle once SheepCount moves them to People. Requires `20270103020000_circle_visitors_to_outreach.sql` before the app is deployed.

- Ask for first name, last name and birthdate for every newcomer, and warn when there is no mobile number or Facebook link for follow-up.

- Add QR check-in for Circle gatherings, and keep guests who check in when a leader saves attendance.

- Redesign the Profile page with a cover, level card, milestone rewards, achievement badges, weekly challenge progress, and Posts, Achievements, Rewards and Activity Log tabs.

- Add member levels, XP and recognition rewards, off by default; organization administrators switch it on in Community settings. XP is derived from challenges, attendance, reflections, Bible highlights and posts with weekly limits. Only the member sees their XP. A small toast announces new XP or a new level once.

- Simplify the account menu: add Profile, rename Members to Browse Members, group leader tools under Manage, drop links the desktop sidebar already has, and move Change password into Profile settings.

- Read English and Tagalog devotional text from the CMS’s localized fields within one document, including search, language switching, sharing, and Facebook publishing.

- Correct source-map and tempy lockfile version metadata so Cloudflare’s npm 10 clean install succeeds.

- Use each devotion’s permanent slug in copied share messages and automated Facebook captions, link previews, and follow-up comments; retain the daily quick link.

- Default the bare daily devotional URL to Tagalog, keep English links explicit, and fetch current daily HTML outside the PWA navigation cache.

- Load the ASD equivalent of English-numbered 2 Corinthians 13:14 in Tagalog devotionals, with matching scripture links, share references, and a verse-numbering note.

- Restore today’s English and Tagalog devotionals by matching daily selection to the Foundations category.

- Fall back from devotional covers to category artwork, then the branded Circles image across cards, the reader, and social sharing.

- Preserve English or Tagalog in devotional URLs, browsing, and shared previews. Localize copied Tagalog share messages and load Tagalog scripture passages.

## 0.7.1 — 2026-12-24

- Replace native image sharing with Copy share image. Use icon-only image controls with descriptive tooltips and keep the download fallback.

## 0.7.0 — 2026-12-23

- Add Share with image using the device share menu and Download image as a fallback, while retaining both devotional copy actions.

## 0.6.1 — 2026-12-23

- Include the main scripture reference in copied devotional messages, separate the title, and close with Circles by ELGC.

## 0.6.0 — December 23, 2026

- Added “Copy share message” beside “Copy link” on devotionals, including the reading title, Circles by ELGC, summary, and reading link as plain text.
- Updated devotional preview titles to “Today’s Devotional: [Title] | Circles by ELGC” and refreshed share links.

## 0.5.0 — December 23, 2026

- Matched the desktop bell and avatar to 44px glass circles, with profile details expanding on hover, keyboard focus or menu opening.
- Added clearer liquid-glass highlights and smooth expansion while retaining reduced-motion and reduced-transparency preferences.
- Routed devotional thumbnails through a public same-origin 1200×630 JPEG endpoint, with a local fallback and refreshed share links.
- Return retryable errors during CMS outages rather than allowing generic successful pages to become cached social previews.

## 0.4.2 — December 23, 2026

- Made desktop glass controls and dropdowns more transparent while retaining readable text and icons.
- Included the manual devotional landing layout: the featured devotional replaces the separate title block, with an accessible page heading retained.

## 0.4.1 — December 23, 2026

- Added frosted glass surfaces, light borders and soft shadows to desktop notification and account controls and dropdowns so they remain legible over images.
- Kept the header transparent and mobile unchanged, with opaque fallbacks and support for reduced transparency.

## 0.4.0 — December 22, 2026

- Opened devotional reading to signed-out visitors and refreshed shared-link previews.
- Replaced NIV with public-domain BSB and ASV, including selectable verse highlights.
- Collapsed mobile devotional section shortcuts into an icon dropdown.
- Removed the desktop header row and slogan while keeping notifications and account controls at the top right; mobile navigation is unchanged.

## 0.3.1 — December 22, 2026

- Preserved health, telemetry, and existing public sharing routes before the SPA asset fallback.
- Avoided unnecessary public-community lookups for private app routes.

## 0.3.0 — December 22, 2026

- Connected daily devotionals to the existing ELGC Sanity CMS, including rich text and reusable images.
- Added featured readings, topic browsing, search, sorting, pagination, reflection, prayer, and further reading.
- Added inline main scripture, copy-link actions, and devotional-specific sharing thumbnails.
- Fixed Bible book, chapter, and verse URL filters and widened the Bible heading and banner while preserving reading width.
- Updated the development DOM parser dependency to address its published denial-of-service advisory.

## 0.2.0 — December 21, 2026

- Added five scheduled weekly Circle challenges and challenge-tagged feed stories.
- Added profile achievements, completion celebrations and personal/Circle progress.
- Linked gatherings to their weekly challenge and a ready-to-use icebreaker.
- Protected completion retries, photo requirements, private submissions and moderation.
- Added scheduled cleanup for abandoned challenge uploads and patched runtime/build dependencies.
