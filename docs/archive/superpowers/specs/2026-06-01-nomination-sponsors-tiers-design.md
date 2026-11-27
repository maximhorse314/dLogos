# Nomination Sponsors — Multi-sponsor tiers + rich sponsorship + "Sponsored By" UI

Date: 2026-06-01
Branch: `feature/bld-2162` (extends PR #1749)

## Problem

PR #1749 added a **single** sponsor per nomination (`nomination_sponsors`, one row per
podcast+guest). We now need:

1. **Multiple sponsors per nomination**, each with an optional image (logo), URL, and a
   comment (why they're sponsoring).
2. A **metadata jsonb** field holding `tier` (extensible for future fields).
3. A **tiered "Sponsored By" section** on the nomination page that makes sponsors look
   great, with the top tier getting the most visibility.
4. The top-tier sponsors (3 of them) surfaced **above the fold** via a "Presented by" strip.
5. Seed the JRE × `@saylor` nomination with the 6 sponsors from the
   `/prototypes/saylor-on-rogan` design, so it's live on testnet.

## Decisions (locked with user)

- **Seed-only this pass.** Schema + public API + frontend + seed. No full multi-sponsor admin
  editor UI yet (the existing single-sponsor admin API is generalized so it doesn't break).
- **Tiers = Gold / Silver / Bronze** (renamed from Presenting/Premier/Supporting).
  Gold = top (above fold, most visibility), Silver = mid, Bronze = base.
- **Above-the-fold = a slim full-bleed "Presented by" strip** above the hero showing Gold
  sponsors (mirrors the prototype's top `SponsorBar`). The full tiered section renders lower.

## Data model

Evolve `nomination_sponsors` from one-row-per-nomination to many. New **additive, idempotent**
migration (guarded with `IF EXISTS` / `IF NOT EXISTS`, per prod-drift convention):

- `DROP INDEX nomination_sponsors_nomination_idx` (the UNIQUE `(podcast_id, lower(x_handle))`)
- `ALTER COLUMN logo_url DROP NOT NULL` (image is optional → wordmark fallback)
- `ADD COLUMN comment text` — why this sponsor is backing the conversation
- `ADD COLUMN metadata jsonb NOT NULL DEFAULT '{}'::jsonb` — holds `tier`
  (`'gold'|'silver'|'bronze'`) plus future fields (e.g. wordmark fallback `bg_color`/`fg_color`)
- `ADD COLUMN sort_order int NOT NULL DEFAULT 0` — ordering within a tier
- `CREATE INDEX` (non-unique) on `(podcast_id, lower(x_handle))` for lookups

RLS (public select, service-role write) and the `updated_at` trigger already exist — unchanged.

## Seed

Second migration seeds the 6 Saylor sponsors for podcast slug
`the-joe-rogan-experience-684639a4` × `@saylor` (resolve podcast_id by slug; skip silently if
the podcast row is absent). Logos use the committed `/public/logos/sponsors/*.png` assets,
stored as host-relative paths (`/logos/sponsors/strike.png`) so they resolve on testnet AND
prod without env-specific URLs. Idempotent: delete existing rows for this nomination, re-insert.

| Sponsor   | Tier   | sort | comment (why) |
|-----------|--------|------|----------------|
| Strike    | gold   | 0    | Presenting backer — funding $50k of the appearance pot. |
| Casa      | gold   | 1    | Funding the pot + 1-yr custody plans for the top 25 backers. |
| River     | gold   | 2    | Matching every fan pledge above $100. |
| Swan      | silver | 0    | Covers Saylor's travel + post-show share-card distribution. |
| Unchained | silver | 1    | Backs $25k toward the show-day production budget. |
| Bitwise   | bronze | 0    | Sponsors the research dossier delivered to Rogan's team. |

(3 Gold → 3 above-the-fold presenting sponsors, as requested.)

## API

- **Public GET** `pages/api/v2/podcasts/[id]/guests/[xHandle]/sponsor.ts` → returns an **array**
  ordered by tier rank (gold→silver→bronze) then `sort_order`. `NominationSponsor` type gains
  `comment` and `metadata`. (Path kept; payload shape changes to a list.)
- **Server** `lib/admin-share-cards/fetchNominationContext.ts` → order + `limit(1)` instead of
  `maybeSingle()` (no longer unique) so HTML share-card tokens use the primary (first Gold) sponsor.
- **Admin** `pages/api/v2/admin/podcasts/[id]/guests/[xHandle]/sponsor.ts` → generalize from
  upsert-by-handle to: GET returns the list; PUT inserts (no `id`) or updates (with `id`);
  DELETE by `id`. Keeps the API functional under the multi-row model without building UI.

## Frontend

- `useNominationSponsors(podcastId, xHandle)` hook (replaces singular) → `{ sponsors, isLoading }`.
- `lib/nomination/sponsorTiers.ts` — tier → `{ rank, label, accent, icon }` map + a
  `sortSponsorsByTier()` helper. Single source of truth for ordering and styling.
- `components/nomination/NominationSponsorChip.tsx` — logo chip with colored-wordmark fallback
  (adapted from the prototype `SponsorWordmark`). Used by both the strip and the section.
- `components/nomination/NominationPresentedByStrip.tsx` — slim full-bleed "Presented by" strip
  rendering Gold sponsor chips; rendered just above the Hero (only when Gold sponsors exist).
- `components/nomination/NominationSponsorsSection.tsx` — the tiered "Sponsored By" section
  (replaces the singular `NominationSponsorSection`): Gold = large prominent cards, Silver =
  2-col grid, Bronze = compact grid. Each card shows logo/wordmark, name, tagline, comment,
  and a "Visit site →" link. Renders nothing if there are no sponsors.
- Guest page wiring (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`): swap the hook,
  render the strip above the hero, render `NominationSponsorsSection` in the existing `sponsor`
  config slot, and derive `primarySponsor = sponsors[0]` for the existing share-image opts.

## Testing

- Unit: `sortSponsorsByTier` ordering (gold→silver→bronze, sort_order within tier; unknown
  tier sorts last).
- Render: `NominationSponsorsSection` groups by tier and shows comment; `NominationPresentedByStrip`
  renders only Gold and nothing when empty.

## Out of scope (this pass)

- Multi-sponsor admin editor UI (add/edit/reorder/upload). API is generalized; UI is later.
- Canvas share-card footer redesign — the existing single-sponsor footer keeps working off the
  derived primary sponsor.
- Seeding-tracker changes — the existing `sponsor` flag (EXISTS check) still holds under multi-row.
