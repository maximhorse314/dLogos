# Phase 3: Nomination page renders fully from fixtures (read path)

Status: Done. Gate results: rich page (Carmack/JRE), sparse page (Jensen/Acquired, X-less nominee) AND home all render 200 in loose and DEMO_STRICT modes with zero unmocked throws and zero api 500s in a headless-chromium eyeball; 66 demo tests green. Scope grew deliberately: home/landing needed get_global_metrics, get_podcast_engagement_metrics, get_user_list, get_podcast_list, get_recent_pledge_totals (they fire on every page), plus increment_nomination_page_views (fires on nom page load, pulled forward from phase 4). Builder lessons the plan missed: real routes use all three postgrest embed forms (column-name relation, !fk hint, !constraint_name hint) AND two-level nesting (videos -> signature -> signer), so the one-level restriction was lifted (the resolver was already recursive); embed segments carry whitespace before parens; storage got a scoped benign fake (share-image upload 500'd every page view otherwise). Fixture lesson: match real column names exactly (podcast_embedded_media.asset_url, not url - detectPlatform crashed on the invented column). Known acceptable console noise: PostHog dummy-token warn, favicon 404s, null-image proxy 400s, X-less page-view tracking 400 (pre-existing product gap), SVG hydration warn (pre-existing).
Depends on: Phase 2 seam live.

## Goal

`/podcasts/<slug>/guests/<nominee-slug>` renders complete and demo-worthy: hero, counts, topics, media, supporters, share section. SSR (gSSP) and every client hook resolve from the store. Zero unmocked throws on page load.

## Fixture content (mocks/demo/fixtures/)

Author 2 podcasts (one rich "hero" demo podcast, one sparse) and 2 nominees on the rich one. Tables the page queries (verified by grep of the gSSP + the signatures/topics/media routes):

- `podcasts` (include `page_config`, `host`, `host_x_handle`, slug, image_url)
- `profiles` (nominee with `profile_type='reserved'`-style fields, a host profile, 6-8 voter profiles for the supporters wall; respect slug format `name-<hex>` since gSSP branches on slug-vs-handle by hyphen)
- `nomination_signatures` (10-15 rows across the two nominees; `x_handle` values MUST be `@lowercase`, the CHECK constraint format, g21/g29 apply)
- `topics` (mix of `statement`/`question`, some `ai_generated` source, votes spread)
- `podcast_embedded_media`, `podcast_nomination_metadata` (hook, why_this_matters markdown), `nomination_custom_share_templates` (can be empty), `nomination_videos` (empty ok)
- relations.ts entries: `nomination_signatures.signer_id -> profiles.id`, `nomination_signatures.nominee_profile_id -> profiles.id`, `topics.*` as discovered

Fixture rule going forward (this is the discipline): fixture files are per-table JSON, ids are stable readable strings ("pod-jre", "prof-elon"), cross-references by those ids. Deterministic, diffable, no faker.

## RPC handlers to implement (move each OUT of OUT_OF_DEMO_SCOPE as it lands)

From the gSSP (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx`):
- `get_podcast_nomination_votes` - the workhorse. Group `nomination_signatures` by nominee, join nominee profile, return the aggregated shape the page destructures (`nomination.nominee`, counts). Reverse-engineer the exact return shape from how the page and `pages/api/v2/podcasts/[id]/nominations/index.ts` consume it, not from the SQL.
- `get_topics_with_stats` (called twice: statements and questions) - filter by podcast + optional speaker handle + type, compute vote/comment counts from store.
- `get_nomination_signer_stats`
- `get_nomination_shares_count`
- `get_nomination_page_views`

From the client-hook API routes hit on page load (watch the dev console/network tab on first render and implement what actually fires):
- `get_podcast_nomination_votes_count`
- `get_nomination_field_counts`
- `get_nomination_boost_summary`
- anything else that throws during the eyeball, that is the fail-closed loop working as designed

Handler style rule (the discipline): a handler is a small pure function `(store, args) => data`, one file per handler under `mocks/demo/supabase/rpcs/`, registered by name in `registry.ts`. It reads/writes ONLY through the store. Plausible over exact: replicate shape faithfully, approximate ranking/trending math freely.

## Steps

1. Author fixtures, seed at boot, restart dev.
2. Load the page. Work the throw-list top down: each `unmocked rpc` gets a handler, each legit warn gets fixtures or an OUT_OF_DEMO_SCOPE entry (e.g. `reserved_profiles` as "empty", dead code path).
3. Each handler gets a focused jest test against a seeded store (shape assertions, not exact SQL parity).
4. Sparse-podcast check: the second podcast renders acceptable empty states, proving fixtures do not have to be complete for a page to hold up.

## Verification gate

- `DEMO_MODE=1` load of the rich nominee page: visually complete (screenshot into the PR), no error toasts, terminal free of unmocked throws.
- `DEMO_STRICT=1` load of the same page: also clean (all tables the page touches are either fixtured or explicitly registered).
- `npm test` green (handler tests + coverage test now asserting the moved entries exist in RPC_HANDLERS).
- Non-demo `npm run dev` still untouched and normal.

## Explicitly out of scope

Writes of any kind (Phase 4), campaign pages (Phase 5), explore/search pages (ES boundary, stays fail-closed).
