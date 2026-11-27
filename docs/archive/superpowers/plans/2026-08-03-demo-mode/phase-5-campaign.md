# Phase 5: Campaign page (read + sign)

Status: Done. /petitions/ai-safety-debate renders complete in DEMO_STRICT (hero, context, signer avatars, sign rail w/ progress, speaker/podcast nominate sections w/ honest empty states) and the sign loop closes headless-verified: 8 -> Add your support -> 9 -> reset -> 8, zero api 500s. Reality-check results vs the guesses below: SSR is getStaticProps/ISR (not gSSP); the rpcs that actually fire are get_campaign_with_counts, get_campaign_recent_activity, get_campaign_speakers, get_campaign_podcast_nominations, create_campaign_signature AND link_anonymous_nominations_to_signature (fires after EVERY campaign sign, not just deep login - moved out of the ledger); social_feed/sharers/appearances/key_amplifiers never fired and stay ledgered. g12 confirmed live: an empty-media campaign falls back to the hardcoded justice-for-renee hero - the fixture carries its own Unsplash hero to dodge it. Driver lessons: the sign rail has mobile/desktop duplicate forms, so the submit button must be found by walking up from the FILLED email input (a page-wide find() grabbed the other variant and clicked into the void); the speakers search box is a bare text input that steals positional fills (scope by geometry).
Depends on: Phase 4 (the write patterns it establishes are reused here).

## Goal

One demo campaign at `/petitions/<slug>` (the campaign dispatch path in the mega-file `pages/petitions/[slug]/index.tsx`) renders and accepts a signature, so the demo covers both product surfaces.

## Reality check first (30 min, before writing anything)

The petitions mega-file dispatches legacy petition vs campaign. Confirm at implementation time which branch the demo slug should take (campaign, per c8: campaigns are the active system) and grep THAT branch plus `pages/api/v2/campaigns/[slug]/*` for its actual `.from(`/`.rpc(` surface. The list below is the discovery-time expectation; trust the grep of the day over this file.

## Expected fixture tables

- `campaigns` (one row, rich content: title, description markdown, media)
- `campaign_signatures` (8-10 rows)
- campaign speaker/nomination link tables as the routes reveal (`campaign_speakers` or equivalent)
- reuse existing `profiles` fixtures for signers

## Expected RPC handlers (move from OUT_OF_DEMO_SCOPE as implemented)

- `get_campaign_with_counts` (the page workhorse, via `pages/api/v2/campaigns/[slug]/index.ts`)
- `get_campaign_social_feed`
- `get_campaign_sharers`
- `get_key_amplifiers`
- sign path: either `create_campaign_signature` rpc or a direct insert via `pages/api/v2/campaigns/[slug]/signatures/index.ts`; implement whichever the route actually calls. `create_petition_signature` stays OUT_OF_DEMO_SCOPE if only the frozen legacy petition uses it.

## Steps

1. Grep the campaign branch + campaign API routes, correct the two lists above in this file (update the plan, then implement).
2. Fixtures, relations entries, handlers, following the Phase 3 discipline (one handler per file, shape from consumers, plausible math).
3. Sign in browser, follow throws.
4. Campaign-specific hardcoding warning: some campaign content is hardcoded per slug in the frontend (g12: justice-for-renee DEFAULT_MEDIA etc). Pick a demo slug that does NOT collide with those special cases.

## Verification gate

- `DEMO_MODE=1`: campaign page renders complete (screenshot in PR), sign works, count reflects, modal flow (sign -> share) completes.
- `DEMO_STRICT=1` load clean.
- reset endpoint also restores campaign state (it is the same store, verify, do not assume).
- `npm test` green, coverage test reflects moved entries.

## Out of scope

GoFundMe stats section (external fetch, OUT_OF_DEMO_SCOPE "boundary: gofundme"), video voice upload (Mux), legacy petition branch.
