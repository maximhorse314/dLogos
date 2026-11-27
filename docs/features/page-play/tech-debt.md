# Tech debt: page-play

Inherited entries keep their original text; severity and label were assigned from the wording on 2026-10-09 and should be confirmed (and the text trimmed to eight lines) when the entry is next touched.

## [S3][cleanup] Page play sections use negative default orders; podcast PATCH still rejects order < 1 (2026-09-29)

Kairon, Spin and Swipe became page sections (`lib/podcast/defaults.ts`, `lib/profile/sections.ts`).
Kairon and Spin default to orders -2 and -1 so they lead layouts saved before they existed,
without a data migration. The inline `UpdatePodcastSchema` in `legacy/app-router/api/v2/podcasts/handler.ts`
still requires `order >= 1` (the fix is open as PR #2188), so every inline write goes through
`defaultV3SectionsForWrite()` (numbers from 1) and the legacy layout modal re-numbers on save.
Fix: merge #2188, then drop the write-side renumbering. Also: a podcast layout saved before
Kairon was a section takes Kairon's visibility from the old `hero.show_activity_feed` flag until
the section is saved (`V3PodcastPage` `kaironSet`, and the App's `kaironOn` in
`app/(app)/podcasts/[slug]/_lib/pageModel.ts`); drop both once every live podcast layout
carries `activity_chiron`.
