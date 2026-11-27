# Featured Videos section on the guest nomination page

**Date:** 2026-06-01
**Status:** Approved design, ready for implementation plan

## Goal

Surface a curated "Featured Videos" strip on the guest nomination page, directly
under the supporters table. An admin decides which supporter videos appear there.
When nothing is featured, the section shows a single full-width, encouraging card
that invites visitors to record/submit their own video.

## Background: what already exists

This is **mostly already built** — the work is filtering, an admin curation
control, an improved empty state, and a default-visibility flip. No DB or API
changes are required.

- **Section component:** `components/nomination/NominationFeaturedVideosSection.tsx`
  — portrait video tiles in a CSS snap-scroll row, a Mux playback dialog
  (`TestimonialPlaybackDialog`), an "Add your voice" CTA tile, and an editable
  heading. Today it returns `null` for non-admins when empty and shows a small
  grey "No videos yet" box for admins.
- **Page wiring:** `pages/podcasts/[slug]/guests/[xHandle]/index.tsx:4166` renders
  it for `section.id === "featured_videos"`, currently passing
  `videos={approvedVideos}` (all approved, **not** filtered to featured).
- **Data:** `nomination_videos` table has `is_featured BOOLEAN`,
  `moderation_status`, `status`, `media_type ('video'|'audio')`, `mux_playback_id`.
  The GET `/videos` endpoint already filters server-side to
  `moderation_status='approved' AND status='ready'`.
- **Hook:** `hooks/useNominationVideos.ts` exposes `approvedVideos` and a
  `toggleFeature(videoId)` method that POSTs to
  `/api/v2/podcasts/{podcastId}/nominations/{xHandle}/videos/{videoId}/feature`.
  **`toggleFeature` is currently not wired to any UI.**
- **Admin toggle / ordering:** `EditNominationLayoutModal.tsx` +
  `lib/nomination/defaults.ts` drive per-section `visible`/`order`/`title`.
  `featured_videos` is order 12 (right under `supporters` at 11) and **defaults to
  `visible: false`**. `isSectionVisible()` returns the saved value if a page_config
  exists, otherwise the default from `defaultVisibilityFor()`.
- **No video-likes system exists.** The screenshot's heart counts, "···" overflow
  menu, and "View all supporter voices" button are **out of scope** for this work.

## Requirements

1. The Featured Videos section displays **only admin-featured videos**
   (`is_featured === true` and a present `mux_playback_id`).
2. Admins have a usable control to feature / unfeature a specific video.
3. The section is **toggleable by admin** (already true) and **visible by
   default** so it appears under the supporters table without manual setup.
4. When there are no featured videos, the section shows a **single full-width,
   encouraging card** prompting the viewer to add a video — shown to everyone, not
   just admins.

## Design (Approach A — curate inside the section)

The supporters table stays untouched. All featured-video logic lives in
`NominationFeaturedVideosSection`. Cause (featuring) and effect (display) sit in
the same component.

### Data flow

- Page (`index.tsx`, `featured_videos` case) keeps passing the full
  `videos={approvedVideos}` list and additionally passes
  `onToggleVideoFeature={toggleFeature}` (from `useNominationVideos`). `isAdmin`
  and `onAddYourVoice={handleOpenRecordFlow}` are already passed.
- Inside the component, derive two lists from the incoming `videos`:
  - `featured = videos.filter(v => v.is_featured && v.mux_playback_id)`
  - `candidates = videos.filter(v => !v.is_featured && v.mux_playback_id)`
    (admin-only — the pool an admin can promote).

### Render states

| Viewer | featured > 0 | featured === 0, candidates > 0 | featured === 0, candidates === 0 |
|--------|--------------|-------------------------------|----------------------------------|
| Visitor | Featured tiles + "Add your voice" CTA tile | Full-width encouraging empty card | Full-width encouraging empty card |
| Admin | Featured tiles (★ to unfeature) + CTA tile, then candidate tray | Full-width encouraging empty card + candidate tray | Full-width encouraging empty card |

- **Featured tiles:** keep the current `VideoTile` look (portrait poster / audio
  gradient, voter chip, tap-to-play). For admins, overlay a small ★ (filled)
  toggle that calls `onToggleVideoFeature(video.id)` to unfeature; clicking the
  toggle must not trigger playback (stop propagation).
- **"Add your voice" CTA tile:** unchanged, shown at the end of the row whenever
  there is at least one featured tile.
- **Full-width encouraging empty card:** spans the full row width. Megaphone
  icon, a headline that uses the guest's name when available
  (e.g. "Be the first to share why {speaker} matters" / fallback "Sign and share
  why you care!"), a short supporting line, and a prominent "Add your voice"
  button wired to `onAddYourVoice`. Replaces both the old `return null` and the
  old grey admin box.
- **Admin candidate tray:** below the row/empty card, only when `isAdmin` and
  `candidates.length > 0`. A subtle labelled group ("Feature supporter videos")
  of dimmed candidate tiles, each with a ☆ (outline) toggle calling
  `onToggleVideoFeature(video.id)` to promote. Tapping a candidate tile still
  opens playback so admins can preview before featuring.

### Default visibility

- Flip `featured_videos` to `visible: true` in `lib/nomination/defaults.ts`
  (single source of truth; `defaultVisibilityFor()` and the layout modal both
  read it). Order stays 12. Nominations with an existing saved `page_config` that
  explicitly set it `false` are respected — only configs without it (the common
  case) flip on. Admins can still toggle it off in the layout modal.

### Out of scope

- Per-video likes / heart counts (no system exists).
- "···" overflow menu on tiles.
- "View all supporter voices" link/button.
- Any change to the supporters table, its Media/Featured tabs, or the
  signature-feature star.

## Components / interfaces touched

- `components/nomination/NominationFeaturedVideosSection.tsx`
  - New optional prop: `onToggleVideoFeature?: (videoId: string) => void | Promise<void>`.
  - New internal pieces: `featured`/`candidates` derivation, `FeaturedEmptyCard`
    (full-width), admin ★/☆ toggle on tiles, admin candidate tray. The existing
    `VideoTile` and `AddYourVoiceTile` are reused/extended.
- `pages/podcasts/[slug]/guests/[xHandle]/index.tsx`
  - Add `toggleFeature` to the `useNominationVideos` destructure at line ~2278
    (currently only `approvedVideos` + `isLoading` are pulled).
  - In the `featured_videos` case (line ~4166), pass
    `onToggleVideoFeature={toggleFeature}`, wrapped to fire an optimistic
    "Featured"/"Unfeatured" toast like the supporters `onToggleFeature` at
    `index.tsx:4092`.
- `lib/nomination/defaults.ts`
  - `featured_videos` → `visible: true`.

## Error / edge handling

- Optimistic feature toggle: show a toast on toggle, rely on the hook's `mutate()`
  to reconcile; on failure show an error toast (mirror the supporters
  `onToggleFeature` pattern at `index.tsx:4092`).
- A "ready" video whose `mux_playback_id` hasn't arrived yet is excluded from both
  `featured` and `candidates` (the `mux_playback_id` guard).
- Audio testimonials (`media_type === 'audio'`) use the existing gradient + mic
  fallback tile, same as today.

## Testing

- Storybook stories for `NominationFeaturedVideosSection` covering:
  empty/visitor (full-width card), featured tiles (visitor), admin with featured +
  candidate tray, admin empty with candidates.
- `npx tsc --noEmit` and scoped ESLint on the touched files.
- Manual verification via Storybook rather than the live preview server (the
  preview MCP is bound to the main checkout, and implementation happens in a
  worktree).
