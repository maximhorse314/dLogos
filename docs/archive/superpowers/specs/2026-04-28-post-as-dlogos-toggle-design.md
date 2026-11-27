# Post-as-@dlogosxyz Toggle on Admin Seeding Modals

**Date:** 2026-04-28
**Branch:** feature/bld-1863
**Status:** Spec — pre-implementation

## Problem

Admins seed and add content (topics, questions, comments, catalysts, embedded media, updates) on the Nomination page and the V3 Podcast page through several modals. Today the row's author column gets attributed inconsistently:

- AI seeders (`SeedNominationModal`, the standalone per-section `SectionSeedDialog`) hardcode `@dlogosxyz` via `getSeederProfileId()`.
- The manual `AddTopicsDialog` writes the logged-in admin's profile id when no per-row `asked_by` is given.
- `SeedPageModal` clips/deep-dives currently write `creator_id = null`.

The platform's intent is that admin-added content should appear authored by the platform account `@dlogosxyz` — but admins should still be able to opt out of that on a per-action basis to post under their own profile.

## Goal

Add a single, per-modal toggle — **"Post as @dlogosxyz"** — that:

- Defaults **ON** in every affected modal.
- When ON, writes the row's author column (`creator_id` / `author_id` / `created_by`) as the `@dlogosxyz` profile id.
- When OFF, writes the logged-in admin's own profile id.
- Is shown only on modals/sections whose row has an author column. Sections that write to author-less tables (e.g., `podcast_nomination_metadata` for "Why This Matters") do NOT get the toggle — it would be cosmetic.

Out of scope: vote/signature modals (`AddVotesForNomination`, `AddSignaturesForCampaign`) where each row is intentionally attributed to the individual voter/signer the admin pasted in. Those keep today's behavior. Petition / blog editor are also out of scope (different system, not on Nomination/Podcast/Speaker pages).

## Surface Area

### Modals receiving the toggle

| Modal / Dialog | Sections affected | Table | Author column |
|---|---|---|---|
| `components/admin/AddTopicsDialog.tsx` | Manual topic add | `topics` | `creator_id` (fallback only — `asked_by` per row still wins) |
| `components/admin/SeedNominationModal/SeedNominationModal.tsx` | Topics & Questions | `topics` | `creator_id` |
| ↳ | Embedded Media ("What People Are Saying") | `podcast_embedded_media` | `creator_id` (and `approver_id`) |
| ↳ | Updates | `nomination_updates` | `author_id` |
| ↳ | Catalysts | `nomination_catalysts` | `created_by` |
| ↳ | Seed Comments | `topic_comments` | `author_id` |
| `components/admin/SeedPageModal/SeedPageModal.tsx` | Clips / Highlights | `podcast_embedded_media` | `creator_id` |
| ↳ | Deep Dives | `podcast_embedded_media` | `creator_id` |
| `components/admin/SectionSeedDialog.tsx` (standalone, shared) | Nomination: Catalysts, Updates, Embedded Media, Seed Comments, Topics & Questions | (per row above) | (per row above) |
| ↳ | V3 Podcast: Clips-Highlights, Dive Deeper | `podcast_embedded_media` (via `/api/v2/embedded-media` POST) | `creator_id` |

### Sections explicitly skipped (no author column)

- `SeedNominationModal` → Why This Matters (`podcast_nomination_metadata`).
- `SeedPageModal` → Zeitgeist (no DB write), Episode Breakdown (no DB write), Categories & Similar Pods (patches `podcasts` row).
- `SectionSeedDialog` → V3 Categories & Similar, V3 Similar Pods (patches `podcasts` row).
- `components/nomination/NominationContextSection.tsx` (Why This Matters direct callback) — same reason.

## Design

### New shared pieces

**`components/admin/PostAsDlogosToggle.tsx`** — small bar with a checkbox + the live target's avatar + handle. ON → `@dlogosxyz`. OFF → the current admin's own profile (avatar, name, handle).

Props:

- `value: boolean`
- `onChange: (next: boolean) => void`
- `currentAdmin?: { id: string; firstName?: string; lastName?: string; xHandle?: string; imageUrl?: string }` — optional override for Storybook / tests.
- `disabled?: boolean` — used while a request is in flight.

The component fetches `@dlogosxyz`'s public profile and (when `currentAdmin` is not passed) the logged-in admin via SWR keys that are reused across instances so multiple modals share the same in-flight request.

**`hooks/admin/usePostAsDlogos.ts`** — returns `{ postAsDlogos, setPostAsDlogos, withAuthorPayload }` where `withAuthorPayload(body)` shallow-merges `{ post_as_dlogos: postAsDlogos }` into a request body. Calling sites use this to keep the wire format identical across modals.

**`utils/admin/resolveAuthorId.ts`** (server) — `resolveAuthorId(supabase, postAsDlogos: boolean | undefined, adminAuthUid: string): Promise<string>`:

- If `postAsDlogos === false`: return the admin's profile id (`SELECT id FROM profiles WHERE supabase_user_id = adminAuthUid LIMIT 1`).
- Otherwise (true OR undefined): return `getSeederProfileId(supabase)`. Treating `undefined` as `true` preserves today's hardcoded `@dlogosxyz` default for any caller that doesn't send the field.
- Throws on either lookup miss with a clear, distinct error message so logs identify which lookup failed.

### Toggle placement

- One toggle per modal. The bundled modals (`SeedNominationModal`, `SeedPageModal`) keep one shared toggle at the top; it applies to every authored sub-section in the bundle. The label inside the bundled modals reads **"Post authored sections as @dlogosxyz"** to set expectations for the no-op sections in the bundle.
- `SectionSeedDialog` accepts a new prop `showAuthorToggle: boolean`. Each calling site passes `true` for sections with author columns and `false` for sections without. The toggle is rendered only when `true`.
- `AddTopicsDialog` shows the toggle in the header. The toggle controls the *fallback* author for topic rows that don't have a per-row `asked_by`. A small helper line beneath the toggle reads: "Rows with an `asked_by` handle keep that attribution."

### Wire format

A single optional boolean field on the request body for every endpoint that resolves an author:

```json
{ "post_as_dlogos": true }
```

When the field is omitted on the server, default is `true` (matches today's hardcoded `@dlogosxyz` for AI seeders). When `false`, the admin's own profile id is used.

### Server endpoints touched

- `pages/api/v2/admin/seed-nomination/topics-questions.ts`
- `pages/api/v2/admin/seed-nomination/embedded-media.ts`
- `pages/api/v2/admin/seed-nomination/updates.ts`
- `pages/api/v2/admin/seed-nomination/catalysts.ts`
- `pages/api/v2/admin/seed-nomination/seed-comments.ts`
- `pages/api/v2/admin/topics/bulk.ts` (toggle controls fallback author only — `asked_by` per row still wins)
- `pages/api/v2/embedded-media/index.ts` POST path (admin write of clips / deep dives / "what people are saying" embedded media)

Each endpoint:

1. Reads `post_as_dlogos` from the body (optional boolean).
2. Calls `resolveAuthorId(supabase, post_as_dlogos, req.user.id)`.
3. Uses the returned id as the row's author column.

The Why-This-Matters endpoint and V3 generation-only endpoints (clips-highlights, deep-dives, category-similar) do not change. The toggle value rides along on whichever follow-up endpoint actually writes the row (e.g., `/api/v2/embedded-media` POST when the admin saves V3 clips).

### `getSeederProfileId` reuse

`utils/seedNomination/seeder.ts` already memoizes the `@dlogosxyz` profile lookup and throws on miss. `resolveAuthorId` reuses it as-is for the ON path; no changes needed there.

## Data Flow

1. Modal mounts. `usePostAsDlogos` initialises state to `true`.
2. `<PostAsDlogosToggle />` renders at the top, showing `@dlogosxyz`'s avatar/handle as the target.
3. Admin (optionally) flips the toggle. The component re-fetches the admin's profile (or reads its cached SWR value) and updates the displayed target to the admin's own avatar/handle.
4. Admin clicks Save / Apply. The submit handler appends `post_as_dlogos` to every relevant POST/PATCH body. For `SeedNominationModal`, the same value is fanned out to all 6 sub-section requests. For `SeedPageModal`, the value is forwarded to the eventual `/api/v2/embedded-media` POST that commits clips/deep-dives.
5. Server endpoint receives the request, calls `resolveAuthorId(...)`, writes the row, returns success.

## Error Handling & Edge Cases

- **`@dlogosxyz` profile missing.** `getSeederProfileId` throws today; we preserve that. No silent fallback.
- **Admin profile missing.** If the toggle is OFF and the admin's `supabase_user_id` has no row in `profiles`, `resolveAuthorId` throws a clear 500 naming the missing profile. We do NOT fall back to `@dlogosxyz` — that would silently misattribute.
- **Non-admin caller flips toggle.** Existing admin auth (`withApiSecurity` + admin role check) still gates every endpoint. Toggle adds no new auth surface.
- **`asked_by` precedence (`AddTopicsDialog`).** Per-row `asked_by` always wins; the toggle is the fallback only. Documented inline in `topics/bulk.ts`.
- **Bundled modal partial failure.** If a sub-section fails after earlier sub-sections committed rows under the chosen author, no rollback is added (matches today's behavior). The toggle does not change retry/transaction semantics.
- **Client/server default mismatch.** Server treats missing field as `true` for safety. Old client + new server: rows still attributed to `@dlogosxyz`. New client + old server: server ignores the field and uses today's hardcoded behavior — which is `@dlogosxyz` for AI seeders and admin for manual `topics/bulk`. Worst case: a user toggles OFF on `topics/bulk` and gets the admin id (today's behavior). Acceptable.
- **Existing `null` `creator_id` in `podcast_embedded_media`.** Per the brainstorming decision, we do NOT backfill. New rows get the toggle's resolved id; old rows stay `null`.

## Testing

### Unit tests

- `utils/admin/resolveAuthorId.test.ts`:
  - ON (or omitted) returns the seeder id.
  - OFF returns the admin's profile id.
  - Missing admin profile throws a distinct error.
  - Missing `@dlogosxyz` profile throws a distinct error.
- `components/admin/PostAsDlogosToggle.test.tsx`:
  - Defaults to checked.
  - Target avatar/handle reflects toggle state.
  - Toggling fires `onChange` with the new value.
  - Renders nothing when `showAuthorToggle === false` (in `SectionSeedDialog`).

### Integration tests (per affected endpoint)

For each of the 7 server endpoints touched:

- POST with `post_as_dlogos: true` → row's author column is the seeder id.
- POST with `post_as_dlogos: false` → row's author column is the admin's profile id.
- POST with the field omitted → row's author column is the seeder id (default).
- (Only `topics/bulk`) row with `asked_by` ignores the toggle and uses the `asked_by` user's id.

### Storybook

- New story for `PostAsDlogosToggle` covering ON, OFF, with-admin, and loading (no admin) states.
- Update existing stories for `AddTopicsDialog`, `SeedNominationModal`, `SeedPageModal`, `SectionSeedDialog` so the toggle appears in their stories.

### Manual QA checklist

- Open every modal in the surface table; verify the toggle is present, defaults ON, and shows `@dlogosxyz`'s avatar/handle as the target.
- For each, save with the toggle ON; query the DB and confirm the row's author column is `@dlogosxyz`'s profile id.
- For each, save with the toggle OFF; confirm the row's author column is the logged-in admin's profile id.
- V3 Podcast page → open `SectionSeedDialog` for Clips-Highlights, Apply, confirm `podcast_embedded_media.creator_id` reflects the toggle value.
- V3 Podcast page → open `SectionSeedDialog` for Categories & Similar Pods; confirm the toggle is NOT shown.
- `SeedNominationModal` → confirm the modal-level toggle is rendered once and applies to all five authored sub-sections; confirm the Why-This-Matters sub-section runs unaffected.
- `AddTopicsDialog` → submit a mix of rows (some with `asked_by`, some without) with the toggle OFF; confirm `asked_by` rows use the per-row user and the others use the admin.

## Migration / Rollout

- No DB migration required. No backfill of existing `null` `creator_id` rows in `podcast_embedded_media`.
- Server-side default of `post_as_dlogos = true` keeps existing automated callers (if any) emitting the same behavior they emit today.
- No feature flag — the toggle is shipped enabled with the safe default.

## Files Touched (estimated)

**New:**

- `components/admin/PostAsDlogosToggle.tsx`
- `components/admin/PostAsDlogosToggle.stories.tsx`
- `components/admin/PostAsDlogosToggle.test.tsx`
- `hooks/admin/usePostAsDlogos.ts`
- `utils/admin/resolveAuthorId.ts`
- `utils/admin/resolveAuthorId.test.ts`

**Modified:**

- `components/admin/AddTopicsDialog.tsx`
- `components/admin/SeedNominationModal/SeedNominationModal.tsx`
- `components/admin/SeedPageModal/SeedPageModal.tsx`
- `components/admin/SectionSeedDialog.tsx`
- All five nomination section components that mount `SectionSeedDialog` (`NominationCatalystsSection`, `NominationUpdatesSection`, `NominationEmbeddedMediaSection`, `NominationWhatPeopleAreSayingSection`, `ShapeDiscussionSection`) — pass `showAuthorToggle={true}`.
- V3 Podcast page seed dialog mounts in `components/podcast/v3/V3PodcastPage.tsx` — pass `showAuthorToggle` per section (true for Clips-Highlights and Dive Deeper; false for Categories & Similar and Similar Pods).
- `pages/api/v2/admin/seed-nomination/topics-questions.ts`
- `pages/api/v2/admin/seed-nomination/embedded-media.ts`
- `pages/api/v2/admin/seed-nomination/updates.ts`
- `pages/api/v2/admin/seed-nomination/catalysts.ts`
- `pages/api/v2/admin/seed-nomination/seed-comments.ts`
- `pages/api/v2/admin/topics/bulk.ts`
- `pages/api/v2/embedded-media/index.ts`

## Open Questions

None at write time — scope, off-state, toggle granularity, and backfill all confirmed in brainstorming.
