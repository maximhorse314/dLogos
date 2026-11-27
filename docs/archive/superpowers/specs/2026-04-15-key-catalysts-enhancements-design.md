# Key Catalysts — Enhancements Design

**Status:** Approved 2026-04-15
**Scope:** [pages/podcasts/[slug]/guests/[xHandle]/index.tsx](../../../pages/podcasts/[slug]/guests/[xHandle]/index.tsx) — Key Catalysts section

## Background

Key Catalysts (KCs) are notable individuals or organizations who lend their voice to a guest nomination. The current implementation supports a single descriptor, single social URL, and shows all KCs in the "Led by" header. Two bugs currently block KC creation, and the feature needs richer admin context, multiple socials, a rally CTA, a "supported" workflow, and proof-of-support display.

## Goals

1. Unblock KC creation (fix two errors in the Add Catalyst flow).
2. Let admins capture *why* each KC matters and link multiple social handles.
3. Let admins mark a KC as having actually supported the nomination, with optional proof URL.
4. Let fans rally a KC via a pre-filled X intent, and display a soft fan-rallied count.
5. Promote only `supported` KCs to the prominent "Led by" header.

## Non-goals

- No oEmbed / link-preview rendering of proof URLs (link button only — see Phase 3).
- No login required for rally (loose dedupe is acceptable).
- No analytics dashboard for rally events.
- No reordering of unsupported vs supported via drag-and-drop — server sorts supported-first, admin's manual `display_order` applies within each group.

## Phasing

The work splits into three independent commits:

| Phase | Scope | Commit boundary |
|-------|-------|-----------------|
| 1 | Bug fixes (descriptor 200→500 already shipped; harden duplicate-name detection) | After conflict-detection patch |
| 2 | DB migration + admin manager modal updates | After migration applied + admin UI lands |
| 3 | Display behaviors (sort, badge, rally, "Led by" filter, proof link) | After display layer lands |

## Phase 1 — Bug fixes

### Bug A: descriptor too long
**Status:** Fixed in commit `db59d5a0` ([catalysts.ts:28,37](../../../pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts#L28)) — Zod `max(200) → max(500)`, input swapped to Textarea with live char counter. Awaiting deploy of `develop` to take effect on dlogos.xyz.

### Bug B: generic "Error creating catalyst"
Likely a UNIQUE constraint violation on `(podcast_id, x_handle, name)` for an existing catalyst, where `error.code !== "23505"` because Supabase wraps the Postgres error differently for service-role inserts.

**Fix:** in [catalysts.ts](../../../pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts) POST handler, broaden the conflict check:

```ts
const isDuplicate =
  error.code === "23505" ||
  error.code === "PGRST409" ||
  error.message?.toLowerCase().includes("duplicate key") ||
  error.message?.toLowerCase().includes("nomination_catalysts_podcast_handle_name_unique");

if (isDuplicate) {
  return res.status(409).json(errorResponse(
    `A catalyst named "${name}" already exists for this nomination.`
  ));
}
```

Same change for PUT update. No DB migration.

## Phase 2 — Schema + admin manager

### DB migration

New file: `supabase/migrations/<timestamp>_extend_nomination_catalysts.sql`

```sql
ALTER TABLE public.nomination_catalysts
  ADD COLUMN comment TEXT,
  ADD COLUMN social_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN supported BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN support_proof_url TEXT;

CREATE TABLE IF NOT EXISTS public.nomination_catalyst_rallies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  catalyst_id UUID NOT NULL REFERENCES public.nomination_catalysts(id) ON DELETE CASCADE,
  dedupe_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT nomination_catalyst_rallies_unique UNIQUE (catalyst_id, dedupe_key)
);

CREATE INDEX idx_nomination_catalyst_rallies_catalyst_id
  ON public.nomination_catalyst_rallies(catalyst_id);

ALTER TABLE public.nomination_catalyst_rallies ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public can read rally counts"
  ON public.nomination_catalyst_rallies FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Public can insert rallies"
  ON public.nomination_catalyst_rallies FOR INSERT TO anon, authenticated WITH CHECK (true);
```

Notes:
- `social_url` (existing column) is **kept** for backward compat. On read, if `social_links = []` and `social_url IS NOT NULL`, the API synthesizes a one-item list with platform inferred from URL.
- No denormalized `rally_count` column — counts are read live via `SELECT count(*)` joined or aggregated, to avoid drift.
- The rally insert policy is open (anon write) because rally is intentionally low-friction and only stores an opaque browser UUID.

### Backend: API schema additions

In [pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts](../../../pages/api/v2/podcasts/[id]/nominations/[xHandle]/catalysts.ts):

```ts
const SocialLinkSchema = z.object({
  platform: z.enum(["x", "linkedin", "instagram", "youtube", "threads", "facebook", "tiktok", "github", "website", "other"]),
  url: z.string().url(),
});

const CreateCatalystSchema = z.object({
  name: z.string().min(1).max(200),
  image_url: z.string().url().optional().nullable(),
  social_url: z.string().url().optional().nullable(), // kept for back-compat
  social_links: z.array(SocialLinkSchema).max(6).optional().default([]),
  descriptor: z.string().max(500).optional().nullable(),
  comment: z.string().max(2000).optional().nullable(),
  supported: z.boolean().optional().default(false),
  support_proof_url: z.string().url().optional().nullable(),
  display_order: z.number().int().min(0).optional(),
});
```

Same additions for `UpdateCatalystSchema` (all optional).

GET response also includes `rally_count` per catalyst (single aggregated query).

### New rally endpoint

`POST /api/v2/podcasts/[id]/nominations/[xHandle]/catalysts/[catalystId]/rally`

Body: `{ dedupe_key: string }` (UUID v4 from frontend localStorage, key `dlogos_browser_id`).

Behavior: insert into `nomination_catalyst_rallies`. On UNIQUE conflict, swallow. Return `{ rally_count: number }` with the post-insert count.

No auth required (`withPublicReadApi` extended to allow POST for this route, or a separate `withPublicMutationApi` helper if simpler).

### Admin manager modal

[components/nomination/NominationCatalystManager.tsx](../../../../components/nomination/NominationCatalystManager.tsx) — new field layout in the form mode:

1. Name (existing, required)
2. Descriptor (existing — short tagline)
3. **Why this catalyst** (new) — Textarea, `maxLength=2000`, char counter, placeholder "Why [name] would be a great catalyst..."
4. Image URL (existing)
5. **Social links** (new) — vertical list of rows. Each row: platform `<select>` + URL `<input>` + × remove button. "+ Add another" button below, disabled when 6 rows present. On first edit of a legacy catalyst, prefill one row from `social_url` if `social_links` is empty.
6. **Mark as supported** (new) — checkbox with label "This catalyst has helped support the nomination"
7. **Support proof URL** (new) — URL input, only rendered when `supported` is checked, label "Link to tweet, post, or article (optional)"

Submit serializes `social_links` to JSON; everything else maps 1:1.

## Phase 3 — Display behaviors

### Main "Key Catalysts" grid

[components/nomination/NominationCatalystsSection.tsx](../../../../components/nomination/NominationCatalystsSection.tsx):

**Sort order**: `supported DESC, display_order ASC, created_at ASC` (server-side in the GET query).

**CatalystCard updates** (within the same file):

```
┌─────────────────────────────────┐
│      [avatar w/ teal ring]      │
│        Catalyst Name            │
│         Short descriptor        │
│  ▾ Why Charlamagne would be a   │  ← expander (hidden by default)
│       great catalyst            │
│  [X][LinkedIn][Insta] icons     │  ← horizontal row from social_links
│                                 │
│      [ Rally Charlamagne ]      │  ← teal button, opens X intent
│         237 fans rallied        │  ← only if rally_count >= 3
│                                 │
│  ✓ Supported   View support →   │  ← only if supported=true
└─────────────────────────────────┘
```

- "Supported" badge: small teal pill, top-right corner of the card or beneath the descriptor (final placement decided during implementation; both fit the existing layout).
- "Why X would be a great catalyst" expander: chevron + dynamic text with first name. Click toggles inline expansion of `comment`. If `comment` is empty, expander is hidden.
- Social icons: reuse `getSocialPlatform()` icon mapping, extended to cover all 10 platforms. Each icon is a link, opens in new tab.
- Rally button (teal, full-width within card padding): on click, opens `https://twitter.com/intent/tweet?text=<encoded>` in a new tab, where the X handle is read from the catalyst's `social_links` (first entry with `platform=x`). Fallback: open the first `social_links` URL directly in a new tab and copy the message to clipboard with a toast "Message copied — paste it on [platform]". Simultaneously POSTs to the rally endpoint with the localStorage browser UUID.
- **Rally message template** (no em dash):

  > Hey @[X handle], would love to hear @[guest X handle] on the dLogos podcast. Help amplify? [nomination URL]

  Falls back to "this guest" if `guest X handle` isn't available.
- "Fans rallied" count: only renders when `rally_count >= 3`. Updates optimistically on click.
- "View support →" link: small text link, only when `supported && support_proof_url`. Opens in new tab.

### "Led by" header in NominationSignedCard

[components/nomination/NominationSignedCard.tsx:96-135](../../../../components/nomination/NominationSignedCard.tsx#L96) — filter the `catalysts` prop to only `supported === true` entries before rendering. If empty, hide the entire "Led by" button.

The `catalysts` prop is already passed in from a parent — verify the parent reads from the same `useNominationCatalysts` hook (which now returns the `supported` flag) and that no extra plumbing is needed.

## Data flow summary

```
Admin manager modal
  └─ POST/PUT /api/v2/.../catalysts ── nomination_catalysts table
                                          │
Public guest page                         │
  └─ GET /api/v2/.../catalysts ───────────┘ (incl. rally_count via subquery)
        │
        ├─ Main Key Catalysts grid (all KCs, sorted supported-first)
        └─ NominationSignedCard "Led by" header (filtered to supported=true)

Fan rally click
  └─ POST /api/v2/.../catalysts/[id]/rally
        │   body: { dedupe_key: localStorage[dlogos_browser_id] }
        ├─ INSERT into nomination_catalyst_rallies (UNIQUE swallows dupes)
        └─ returns updated rally_count
```

## Open questions

None — all clarified during brainstorming.

## Risks

- **Rally abuse**: anon write with localStorage-only dedupe means a determined attacker can inflate counts by clearing storage or rotating browsers. Acceptable per product decision (loose count). If abuse becomes visible, add IP-hash secondary dedupe later.
- **`social_url` deprecation**: keeping the legacy column means two read paths. Mitigated by always normalizing to `social_links` in the API response so the frontend only ever sees one shape. Drop `social_url` in a later cleanup migration once all rows are backfilled.
- **Bug B is a guess**: without server logs we're inferring from screenshot context. The hardened conflict check is defensive and should also help even if the actual cause is different (it improves error messages broadly).
