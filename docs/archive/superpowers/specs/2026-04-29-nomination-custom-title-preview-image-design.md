# Nomination Custom Title — Preview Image & SEO Design Spec

**Date:** 2026-04-29
**Branch:** `feature/bld-1951`
**Status:** Approved for plan

## 1. Goal

When an admin sets a `custom_title` on a nomination (via the existing nomination admin edit UI), it must drive three things in addition to the on-page hero (which already honors it):

1. The **OG/share preview image** rendered by the canvas pipeline — replaces the default tri-color "Get {speaker} on {podcast}" heading with the custom string in the same heading typography.
2. The **SEO `<title>` tag** for the nomination page — replaces the default "Get {speaker} on {podcast} | dLogos".
3. **Image cache invalidation** — when admin saves a new `custom_title` (or clears it), all 5 stored tone variants of the share image are deleted from Supabase storage so the next page load regenerates them with the new heading.

When `custom_title` is null/empty, all three paths must continue to use the existing "Get {speaker} on {podcast}" format. No regression for nominations without a custom title.

Out of scope:
- Server-side canvas regeneration (regen happens lazily client-side on next page load, as today)
- New image variants or layout changes beyond the heading text
- Schema changes (`podcast_nomination_metadata.custom_title` already exists)
- Changes to the speaker / podcast share images (`sd`, `pd`) — only guest variants (`gd`, `gc`, `gt`, `gr`, `gh`) are affected
- Changes to the heading rendering inside the **non-default** guest tone templates (`draw-casual.ts`, `draw-thoughtful.ts`, `draw-rally.ts`, `draw-hype.ts`). Each of those has its own multi-element heading stack (e.g. casual = "GET" / guest name / "ON" / podcast name as four separate elements) that doesn't translate to a single arbitrary string. Only the default (`gd`) template — the one that renders the actual "Get {speaker} on {podcast}" tri-color heading — uses `customTitle`. Stored copies of the other four still get deleted on update (§6) so that the next time the share modal regenerates them they reflect any other concurrent metadata changes; their heading text is still derived from `guestName` / `podcastName`.

## 2. Architecture overview

No new modules. We thread one optional string through an existing pipeline and add a deletion step to one existing endpoint.

```
podcast_nomination_metadata.custom_title  (existing)
        │
        ├──▶ pages/podcasts/[slug]/guests/[xHandle]/index.tsx
        │      ├─ <Head><title>          (NEW: honors custom_title)
        │      ├─ <HeroSection>          (already honors custom_title)
        │      └─ useEnsureShareImages   (NEW: receives customTitle prop)
        │             └─ ensureGuestShareImageDefault({ ..., customTitle })   (NEW arg)
        │                    └─ drawDefaultGuestShare({ ..., customTitle })   (NEW arg + branch)
        │
        └──▶ pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts (PUT)
                ├─ existing: validate + update row
                └─ NEW: if custom_title changed, delete 5 storage variants
                         (gd|gc|gt|gr|gh).jpg under share/guest/{slug}/{handle}/

components/admin/.../<NominationTitleEditUI>   (existing; exact location TBD in plan)
        └─ NEW: on PUT success → router.reload() so useEnsureShareImages
                  re-runs and regenerates with the override
```

## 3. Data model

No migration. Reuses:

- **`podcast_nomination_metadata.custom_title TEXT`** — added in migration `20260414120000_add_custom_title_to_nomination_metadata.sql`. Nullable. Already populated by the admin edit flow.
- **Storage bucket `seo-images`** — paths `share/guest/{podcastSlug}/{xHandle}/{tone}.jpg` where `tone ∈ {gd, gc, gt, gr, gh}`.

## 4. Image generation pipeline

### 4.1 Drawing layer ([lib/canvas-share/draw-default.ts](lib/canvas-share/draw-default.ts))

The drawing function gains an optional `customTitle?: string | null` arg.

- **`customTitle` truthy:** render the title as a single string in **Author 58px bold, white (#FFFFFF)**, with the same word-wrap behavior as today (max 2 lines, max 932px width). All other layout (avatar, gradients, decorations, footer) unchanged.
- **`customTitle` falsy:** existing tri-color rendering — "Get " (white) + `guestName` (gold #FFCC5F bold) + " on " (white) + `podcastName` (purple #826BFF bold). Unchanged.

Wrap behavior must be identical to the current heading: same font metrics, same line height, same max-width (932px), same 2-line cap. Custom titles that overflow 2 lines are truncated using the same overflow path the current renderer applies to long guest+podcast pairs — the plan must read that overflow logic and reuse it verbatim, not invent a new policy.

### 4.2 Generate layer ([lib/canvas-share/generate.ts](lib/canvas-share/generate.ts))

The shared `CanvasShareData` type (in [lib/canvas-share/types.ts](lib/canvas-share/types.ts)) gains an optional `customTitle?: string` field. (Note: an unrelated `customText` field already exists for footer pills in casual/thoughtful/rally/hype — do **not** repurpose it.)

`ensureGuestShareImageDefault` and `ensureGuestShareImages` (the multi-tone batch) gain a `customTitle?: string | null` field on their opts and forward it into the `CanvasShareData` they construct. `ensureDefaultShareImages` (which wraps `ensureGuestShareImageDefault`) gains the same field and forwards it.

Only `draw-default.ts` reads `data.customTitle`. The other four draw functions ignore the field — their multi-element heading stacks remain derived from `guestName` / `podcastName`. (See "Out of scope" in §1 for the rationale.)

### 4.3 Call sites

All callers must pass `customTitle` explicitly. `customTitle` is **always supplied** (as `nomination.custom_title ?? null` or equivalent); falsy values fall through to the legacy format. This makes the fallback intentional, not accidental.

- [pages/podcasts/[slug]/guests/[xHandle]/index.tsx:1263-1273](pages/podcasts/[slug]/guests/[xHandle]/index.tsx#L1263) — `guestShareOpts` builder. Add `customTitle: localCustomTitle` here so `useEnsureShareImages` receives it.
- [pages/podcasts/[slug]/guests/[xHandle]/index.tsx:2795](pages/podcasts/[slug]/guests/[xHandle]/index.tsx#L2795) — direct `ensureGuestShareImageDefault` call after a speaker photo replace. Pass `customTitle: localCustomTitle`.
- [lib/canvas-share/useEnsureShareImages.ts](lib/canvas-share/useEnsureShareImages.ts) — `UseEnsureShareImagesArgs.guest` already passes through `Omit<GuestShareGenerationOpts, "deferUntilIdle">`; once `GuestShareGenerationOpts` has `customTitle`, the hook automatically threads it. The dependency key string at line 64 must include `guest.customTitle ?? ""` so a customTitle change re-triggers the effect.
- [components/podcast/v3/universal-share/UniversalShare.tsx:182-196](components/podcast/v3/universal-share/UniversalShare.tsx#L182) — share modal `opts` builder. The current `opts` has no access to `customTitle`. Two paths:
  1. Add `customTitle?: string | null` to `shareNominee` (the modal's input); the parent (the page) passes `localCustomTitle` in.
  2. Or have the modal fetch metadata itself.
  The plan uses path 1 (parent already has `localCustomTitle` in scope at the page level).

## 5. SEO page title

The page title is built in two places:

- **`getServerSideProps` at [line 720](pages/podcasts/[slug]/guests/[xHandle]/index.tsx#L720)** — the SSR title that ships in `seoProps.seo.title`. Both the bot fast-path (returns at ~line 790) and the user path use this value.
- **`GuestPageSEOHead` fallback at [line 434-438](pages/podcasts/[slug]/guests/[xHandle]/index.tsx#L434)** — only used when `seo?.title` is missing. Rarely hit in practice (SSR always provides it), but should still be consistent.

The metadata fetch that returns `custom_title` (line 826, inside `Promise.allSettled`) currently runs **after** line 720 and only on the user path. To make line 720 honor `custom_title`, we add a small targeted fetch earlier in `getServerSideProps` — right after `nomination` is loaded and before `pageTitle` is built. Pseudocode:

```ts
const { data: customTitleRow } = await supabase
  .from("podcast_nomination_metadata")
  .select("custom_title")
  .eq("podcast_id", podcast.id)
  .eq("x_handle", formattedHandle)
  .maybeSingle();
const customTitle = customTitleRow?.custom_title?.trim() || null;

const pageTitle = customTitle
  ? `${customTitle} | dLogos`
  : `Get ${displayName} on ${podcast.name} | dLogos`;
```

The `GuestPageSEOHead` fallback at line 434-438 receives no nomination metadata, so its fallback stays as today (`Vote for ${displayName} on ${podcast.name} | dLogos`) — acceptable since the SSR path always populates `seo.title`.

## 6. Admin update flow — delete + force refresh

### 6.1 Server: PUT handler change

[pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts](pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts):

1. **Before** the upsert: if the request body includes `custom_title`, read the row's current `custom_title` value (if the row exists).
2. Run the existing upsert.
3. **If `custom_title` was in the request body AND the new value differs from the old** (covers null→value, value→null, value→value, treats missing row as old=null):
   - Resolve the podcast `slug` (the route is keyed by podcast `id` UUID, not slug). Add a SELECT on `podcasts` for `slug` keyed by `podcast_id`, OR fold this into a single join when reading the previous metadata row.
   - Call `supabase.storage.from('seo-images').remove([...])` with all 5 paths in one batch:
     - `share/guest/{podcastSlug}/{xHandle}/gd.jpg`
     - `share/guest/{podcastSlug}/{xHandle}/gc.jpg`
     - `share/guest/{podcastSlug}/{xHandle}/gt.jpg`
     - `share/guest/{podcastSlug}/{xHandle}/gr.jpg`
     - `share/guest/{podcastSlug}/{xHandle}/gh.jpg`
   - The handle in storage paths is normalized lowercase, no `@` prefix — match `formatTwitterHandle()` output (the handler already normalizes).
   - `remove()` is idempotent — silently OK if a file isn't present.
4. Return success.

If the storage call itself errors (network/auth), log it; the DB update has already succeeded. **Do not roll back the DB update on storage failure.** The current handler returns the metadata payload — keep it as the success body; if a warning is needed, append a non-fatal `warning` field, but it's optional (admin will see stale OG until they re-save or images age out).

Empty/whitespace `custom_title`: the existing handler at [line 254-256](pages/api/v2/podcasts/[id]/nominations/[xHandle]/metadata.ts#L254) already does `custom_title?.trim() || null`. **No change needed here.** The change-detection logic must use the post-trim value when comparing.

### 6.2 Client: post-save reload

The admin title-edit UI is in [components/nomination/HeroSection.tsx:46-78](components/nomination/HeroSection.tsx#L46) (`handleEditSave`). It calls the metadata PUT, then `onCustomTitleSaved?.(newTitle)` which the page wires to `setLocalCustomTitle` ([page line 2904](pages/podcasts/[slug]/guests/[xHandle]/index.tsx#L2904)).

After PUT success, **before** calling `onCustomTitleSaved`, trigger a hard reload via `router.reload()` (from `next/router`). On reload:

- SSR re-runs and `getServerSideProps` re-reads `custom_title` (per §5), so `seoProps.seo.title` is fresh.
- `useEnsureShareImages` mounts and HEAD-checks `share/guest/{slug}/{handle}/gd.jpg` — gone (just deleted), so it regenerates via `ensureGuestShareImageDefault({ ..., customTitle })`.
- The default share image uploads with the new override.
- The other 4 tones regenerate next time the share modal opens (also missing from storage).

The success toast (`toast.success("Title updated")` at [HeroSection.tsx:72](components/nomination/HeroSection.tsx#L72)) fires before the reload so the admin sees confirmation. Reload happens immediately after.

## 7. Error handling

| Failure | Behavior |
|---|---|
| Storage `remove()` errors | Log; return `{ success: true, warning: "..." }`. DB update stands. Admin retries by saving again. |
| Storage `remove()` returns "not found" for some files | Treated as success (idempotent). |
| Image regeneration fails on next page load | Existing `useEnsureShareImages` error handling applies — no regression. |
| `custom_title` save succeeds but reload fails | Admin manually refreshes. Subsequent visits regenerate correctly. |

## 8. Testing

- **Manual:** set, change, and clear `custom_title` via the admin UI; on each transition confirm:
  - Hero displays correct title
  - SEO `<title>` matches (DevTools → Elements → `<head>`)
  - All 5 share image variants under `share/guest/{slug}/{handle}/` are deleted from `seo-images` immediately after PUT
  - After page reload, all 5 variants regenerate with the new heading
  - Sharing the URL on a platform that scrapes OG (or a curl with proper UA) returns the new image
- **Manual fallback path:** clear `custom_title` → regenerated images show the legacy "Get X on Y" format.
- **Unit-style:** if drawing functions have isolated tests (verify in plan), add cases covering both branches. Otherwise this is a manual-verification feature; the canvas pipeline isn't currently unit-tested.
- **Storybook:** `HeroSection` already covers the title fallback. No new stories required (canvas drawing isn't storyboardable).

## 9. Decisions log

| Decision | Choice | Why |
|---|---|---|
| Custom title color in image | All white (Author 58px bold) | Single arbitrary string can't be split semantically into "subject" / "predicate"; preserves heading typography exactly. |
| Regen strategy | Lazy on next page load via existing `useEnsureShareImages` | Canvas pipeline is browser-only; server-side regen would need a parallel node-canvas/satori path. Admin reload makes it feel synchronous. |
| Variant scope (rendering) | Only default tone (`gd`) honors `customTitle`; other 4 keep `guestName`/`podcastName` heading | Each non-default tone has a structurally different multi-element heading stack that doesn't translate to a single arbitrary string. User explicitly asked to update "the default image template." |
| Variant scope (cache invalidation) | All 5 guest tones deleted on PUT | Guards against stale variants if the share modal generates them later; small storage cost; idempotent `remove()`. |
| Detection of "changed" in PUT | Old vs. new `custom_title` (including null transitions) | Avoids unnecessary storage churn on metadata edits that don't touch the title. |
| Partial storage failure | Log + non-fatal warning, DB update stands | DB is source of truth; admin can re-save to retry. |
