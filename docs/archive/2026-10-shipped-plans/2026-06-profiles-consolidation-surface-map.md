# Profiles Consolidation — Surface Map (June 2026)

PR 1 (`feature/profiles-consolidation-slugs`) merges `reserved_profiles` into `profiles` as the single identity table. Every public figure now has a `profiles` row with `profile_type = 'reserved'`; claimed users stay `profile_type = 'user'`. Profiles gain a durable `slug` identifier and the scraped columns (`first_name`, `last_name`, `image_url`, `bio`, `x_follower_count`, etc.) are duplicated on `profiles`. Nomination signatures are re-keyed to `nominee_profile_id` (FK → `profiles.id`) with `x_handle` now nullable, enabling X-less nominees. The `nomination_signatures` trigger auto-bridges new handles to profile rows. All writer paths (scrapers, admin, auth, import scripts) are cut over to `profiles`; `reserved_profiles` is **frozen as of this PR's merge day** — no new rows will be written by application code. Roughly 47 app files and several RPCs still READ the frozen table and must migrate in follow-up feature-set PRs (PRs 2–8). Spec: `docs/archive/superpowers/specs/2026-06-10-profiles-consolidation-slug-migration-design.md`. Plan: `docs/archive/superpowers/plans/2026-06-10-profiles-consolidation-slug-migration.md`.

---

## 1. Updated in PR 1

### Migrations (5 new files)

| File | What it does |
|------|-------------|
| `supabase/migrations/20260610100000_enable_unaccent.sql` | Enables `unaccent` extension for slug generation |
| `supabase/migrations/20260610100001_profiles_slug_and_type.sql` | Adds `slug`, `profile_type`, scraped columns to `profiles`; slug generator + trigger |
| `supabase/migrations/20260610100002_merge_reserved_profiles_into_profiles.sql` | One-time merge of all `reserved_profiles` rows into `profiles`; adds `profile_id` bridge column on `reserved_profiles`; FROZEN marker |
| `supabase/migrations/20260610100003_nomination_signatures_nominee_profile.sql` | Adds `nominee_profile_id` FK; makes `x_handle` nullable; backfills from `profiles`; attaches sync trigger |
| `supabase/migrations/20260610100004_nomination_counts_by_profile.sql` | Rewrites `get_nomination_counts_v2` to group by `nominee_profile_id` (X-less nominees now counted) |

### Application code

| File | What changed |
|------|-------------|
| `supabase/functions/x-profile-fetcher/index.ts` | Writes to `profiles` instead of `reserved_profiles` |
| `scripts/import-wikidata-speakers/run.mjs` | Upserts into `profiles` instead of `reserved_profiles` |
| `pages/api/v2/admin/speakers/[xHandle]/photo.ts` | Writes photo URL to `profiles` |
| `pages/api/v2/admin/speakers/[xHandle]/hosts-podcast.ts` | Links podcast host via `profiles` row |
| `pages/api/v2/profiles/search.ts` | Searches `profiles` only (no `reserved_profiles` fallback) |
| `pages/api/v2/profiles/add-fans.ts` | Merge-link flow reads `profiles` for follow-check; residual `reserved_profiles` read noted in PR 2 bucket |
| `pages/api/v2/profiles/claim.ts` | Claim flow targets `profiles` |
| `pages/api/v2/profiles/index.ts` | Profile create/update targets `profiles` |
| `pages/api/v2/campaigns/[slug]/add-signatures.ts` | Signature creation uses `nomineeProfileService` |
| `pages/api/v2/auth/index.ts` | X-OAuth adoption flips `profile_type` to `'user'`; shallow-to-deep reparents signatures from reserved profile before delete |
| `services/nomineeProfileService.ts` | New service: slug/handle resolver, get-or-create, signature read helpers — all against `profiles` |
| `pages/api/v2/podcasts/[id]/nominations/index.ts` | Nomination list endpoint reads nominee profiles from `profiles` keyed by `nominee_profile_id`; `reserved_profiles` mention is comment-only |
| `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts` | Create/delete/list signatures via `nomineeProfileService` |
| `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/comment.ts` | Comment on signature uses profile-based resolution |

### Tests added

| File | What it covers |
|------|-------------|
| `supabase/tests/database/identity/profiles_slug.test.sql` | Slug generator/trigger: 8 assertions |
| `supabase/tests/database/identity/nomination_signatures_profile.test.sql` | Signature trigger quadrants + dedupe: 9 assertions |
| `supabase/tests/database/identity/nomination_counts_by_profile.test.sql` | `get_nomination_counts_v2` groups by profile: 5 assertions |
| `supabase/tests/database/characterization/*.test.sql` (4 files) | v1 RPC behaviour lock — proves legacy callers unaffected |
| `services/__tests__/nomineeProfileService.test.ts` | 14 unit tests for all service helpers (mocked Supabase) |
| `pages/api/v2/podcasts/[id]/nominations/[xHandle]/__tests__/metadata.test.ts` | Nomination metadata endpoint contracts |
| `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/__tests__/create-and-delete.test.ts` | Create/delete signature API contracts |
| `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/__tests__/list-query-shape.test.ts` | List signatures query shape + additive slug fields |
| `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/[signatureId]/__tests__/comment.test.ts` | Comment on signature API contracts |

### Additional writers cut over in PR 1

| File | What changed |
|------|-------------|
| `utils/profileResolver.ts` | Removed two-step `reserved_profiles` lookup+insert; now inserts directly into `profiles` with `profile_type='reserved'`, `node_type='kol'\|'fan'`, and `x_follower_count` from Apify data. Return shape `{ handle, id }` is unchanged — callers receive a `profiles.id`. |
| `lib/voteProcessing.ts` (line 578) | Calls `getOrCreateProfile` in `resolveNomineesAndVoters` voter path; returned `id` used as `voterId` → written as `signer_id` on `nomination_signatures` (FK → `profiles.id`). Safe: was already using `profiles.id` return value. |
| `pages/api/v2/admin/topics/bulk.ts` (line 119) | Calls `getOrCreateProfile` to resolve `asked_by` handle; returned `id` written as `creator_id` on `topics` and `voter_id` on `topic_votes` (both FK → `profiles.id`). Safe: same id namespace, no cross-table reference. |

### Deploy notes for PR 1

- Migration `100004` (`nomination_counts_by_profile`) has a millisecond DROP→CREATE window on `get_nomination_counts_v2`; this is covered by scheduling the PR 1 deploy in a low-traffic window.
- `pages/api/v2/auth/index.ts:~266` carries a `TODO(profiles-consolidation)` for the user-vs-user duplicate-handle edge case (pre-existing behaviour, not introduced by this PR); revisit is tracked for the cleanup PR (PR 8).

---

## 2. Feature-set phases (landing in PR #1798, phase by phase)

### Non-functional references (comment-only, no DB reads)

These files appear in a `grep` scan but contain only comments or log strings referencing `reserved_profiles` — they require no migration work:

| File | Nature of reference |
|------|---------------------|
| `pages/api/v2/podcasts/[id]/nominations/index.ts` | Comment explaining the new read path |
| `pages/api/v2/podcasts/[id]/nomination-votes.ts` | Comment about x_handle normalisation format |
| `components/campaign/CampaignSpreadSection.tsx` | JSDoc type comment |
| `components/explore/SaylorHeroCard.tsx` | Code comment about image URL source |
| `components/nomination/ReplaceSpeakerPhotoModal.tsx` | JSDoc comment only |
| `components/podcast/PodcastHero.tsx` | Seed data comment |

---

### ✅ Phase 2 — Speaker pages, search & sitemap (DONE — commits 10065fad, d702970c, 7211ca7c, b8b0a7f9)

All speaker-display and discovery surfaces now read `profiles`:

| File | What changed |
|------|--------------|
| `pages/api/v2/profiles/[username]/index.ts` + `activity.ts` | reserved_profiles fallback replaced with a consistent username → x_handle → slug lookup chain in `profiles` |
| `pages/api/v2/profiles/recent-dialogues.ts` | reads `profiles`; AI-research cache write-back via service-role (RLS-safe) |
| `pages/api/v2/profiles/research/[profileId].ts` | profiles-first; legacy reserved_profiles ids resolved via the bridge column (deliberate read-only bridge) |
| `lib/load-profiles.ts`, `lib/load-speakers.ts` | single-source `profiles` reads; merge logic removed |
| `pages/api/v2/profiles/add-fans.ts` | speaker-existence check reads `profiles` (redundant-Apify-scrape issue resolved) |
| `pages/api/sitemap-speakers.xml.ts`, `pages/api/llms-full.txt.ts` | `profiles` with filter `profile_type='reserved' OR (node_type='kol' AND is_public)` — registered users still require opt-in |
| `services/nominationSearchService.ts`, `scripts/search-sync/run.mjs` | `profiles` with the discovery filter; ES doc ids change → run `node scripts/search-sync/run.mjs full speakers` once after deploy |
| **RPC** `get_podcast_nomination_votes` (migration `20260610100005`) | joins `profiles`; nominee JSONB gains additive `slug` key; characterization suite green |
| **RPC trigger** `handle_x_profile_lookup` | self-contained: derives node_type from the row's own `x_follower_count`; scrape branch unchanged |

Findings during implementation: `get_podcast_nominations_by_p_id/_by_ids`, `get_enriched_podcast_data`, `search_podcasts` were **already dropped** from the live schema (20251124174622 / 20251020174946) — no work needed. Interactive speaker search (`profiles/search.ts`) intentionally keeps the wider filter without `is_public` (product to confirm).

---

### ✅ Phase 3 — Topics, questions & activity feeds (DONE — commits f05e3f71, 099f3666)

| Surface | What changed |
|---------|--------------|
| **Migration `20260610100006`** | `topics.speaker_profile_id` FK (SET NULL; podcast-level topics keep both NULL) + sync trigger; legacy speaker_x_handle drift normalized in place and locked with a new canonical CHECK; 3-pass backfill + verifier |
| `pages/api/v2/activity.ts`, `lib/podcast/assembleActivity.ts` | activity enrichment reads `profiles` |
| `lib/notifyBulkVoteImport.ts` | Slack notify nominee names from `profiles` |
| `pages/api/v2/podcasts/[id]/infographic-figma-topics.ts`, `legacy/pages-router/share-images/lib/infographic/generator.ts` | single `profiles` read (fallback merge removed) |
| `what-people-are-saying.ts` | topics feed keyed by `speaker_profile_id` (X-less ready); unknown-handle empty-list semantics preserved |
| **Migration `20260610100007`** | `get_user_activity_feed` joins `profiles` (7 branches, shape identical). `get_kol_activity_feed` additionally switched source `podcast_nomination_votes` → `nomination_signatures` and filters by `nominee_profile_id` — **scope note:** this is more than a join swap; the old RPC read the frozen legacy votes table and silently omitted all post-cutover votes from KOL feeds. The switch is a latent-bug fix; output shape unchanged (verified vs sole caller `profiles/[username]/activity.ts`). |

---

### ✅ Phase 4 — Pledges & boosts (DONE — commits d596f57f, a8b240e6)

| Surface | What changed |
|---------|--------------|
| **Migration `20260610100008`** | `nominee_profile_id` on `podcast_pledges` (nullable — podcast-level pledges keep both NULL) and `nomination_boosts` (NOT NULL after backfill; x_handle was already canonical) + sync triggers + backfills + verifiers |
| `pages/api/v2/podcasts/[id]/boost-checkout.ts` | guest name/image from `profiles` |
| `lib/pledging/service.ts` | both nominee-resolution call sites read `profiles` |
| **Migration `20260610100009`** | `get_podcast_votes` joins `profiles` (FK-primary with mutually-exclusive handle fallback — provably no fan-out). Since `get_podcast_nomination_votes` calls it internally, every nomination listing gets the fix. |

Pre-existing bug found during review (not this PR): the orphaned `create_podcast_pledge` v1 RPC violates `total_amount_cents NOT NULL` — tracked separately.

---

### ✅ Phase 5 — Nomination media, milestone emails & admin queues (DONE — commits 40c3656f, 66fcba65, 025c05d2)

| Surface | What changed |
|---------|--------------|
| **Migration `20260610100010`** | `nominee_profile_id` (ON DELETE RESTRICT) on all 7 nomination-children tables via one shared sync trigger; drift tables (`nomination_shares`, `podcast_nomination_research`) deduped, normalized and CHECK-locked; backfills + verifiers. Parallel nominee uniques deferred to cleanup. |
| **Migration `20260610100012`** | `reparent_nominee_content(from,to)` (service-role only) moves all 10 nominee-keyed tables between profiles; the 6 merge/claim delete sites in auth/profiles/claim now call it — content-table RESTRICT no longer blocks claims. |
| Admin queues (`media/pending`, `videos/pending`), milestone tweets (`history`, `retry`) | nominee data from `profiles` (exact-match canonical lookups) |
| `nomination-milestone-email-sender` edge fn, `fetchNominationContext`, `share-image/generate` | `profiles` reads |
| **Migration `20260610100011`** | `call_image_generator_for_podcast_nomination` + `call_image_generator_for_speaker_seo` read `profiles`; the dead SEO trigger on frozen `reserved_profiles` dropped; image-gen dedupe reads `nomination_signatures` |

Review hardening: content-table RESTRICT regression on claim flows caught and fixed via the shared reparent fn; 9 `.ilike` handle lookups tightened to exact-match (underscore-wildcard degradation). Intentional ilike survivor on `nomination_sponsors` (drift table) documented.

---

### ✅ Phase 6 — Explore, campaigns, KOLs & seeding admin (DONE — commits 25929c7b, 86b91b2e, dcd5cc9b)

| Surface | What changed |
|---------|--------------|
| Explore (`featured-nominations` + test, `spotlight`), `campaigns/[slug]/speakers/nominate`, `kols/count`, `kols/favorites`, `kols/moments`, `nominations/hottest`, `UserSettingsForm` | all read `profiles` with the discovery filter (`profile_type='reserved' OR node_type='kol'`); exact-match handle lookups |
| **Migration `20260610100013`** | 5 live RPCs rewritten: `get_admin_seeding_overview` (speaker rows scoped to reserved/kol), `get_campaign_speakers`, `get_campaign_recent_activity`, `get_favorite_speakers_by_profile` (INNER→LEFT join — favorites with absent profiles now surface instead of vanishing), `get_global_metrics` (speakers = reserved∪kol). |

Found already-dead (no work): `get_kol_activity_metrics`, `get_kols_list`, `get_kol_by_x_handle`, `get_nominated_podcasts_by_x_handle`. `get_campaign_podcast_nominations` was already clean.

---

### ✅ Phase 7 — Guest pages & slug-canonical routes (DONE — commits 865d043a, 6e3612c6, 00793017)

| Surface | What changed |
|---------|--------------|
| Guest sub-pages (`index`, `comment`, `next-step`, `share`, `voices`) | read `profiles`; the `[xHandle]` segment now accepts **profile slugs as the canonical form** — legacy handle URLs 308 to `/guests/<slug>` (query preserved; `voices` uses temporary redirects + slug-first static paths to avoid CDN-baked 301s) |
| X-less nominees | fully routable AND votable: synthetic nomination carries `slug`; engage vote flow posts to the slug URL; signature endpoints resolve raw identifiers (slug or handle) and create by `profileId` |
| `pages/api/v2/product/nominations/[slug]/[handle]` | reserved_profiles fallback removed; dead `"reserved_profile"` source value dropped |
| `services/nomineeProfileService.ts` | `resolveNomineeIdentifier(slug-or-handle)` shared by pages + endpoints |
| `get_podcast_nomination_votes_count` | audited — already clean (reads nomination_signatures only); no migration needed |

**Remaining handle-based link builders** (~16 components, e.g. SpeakerCard/engage steps) intentionally left: their data types don't carry `slug` yet and the 308 covers navigation. Migrating them to slug hrefs is PR-8/cleanup work alongside the legacy-unique drops.

---

### ✅ Phase 8 — Final cleanup (DONE — commits f100cc41, 8752e4e2, 55aa9254 + link/docs commit)

| Surface | What changed |
|---------|--------------|
| `lib/voteProcessing.ts`, `pages/api/v2/add-voters.ts` | last app readers/writers cut over to `profiles` |
| **Migration `20260610100015`** | the 7 remaining live RPCs (`call_nomination_signature_notifications`, `call_podcast_nomination_votes_notifier`, both kol-moments notifiers, `get_user_list`, `get_user_by_x_handle`, `send_share_reminder_batch`) rewritten — `pg_proc` prosrc scan for the table now returns zero rows |
| Fixtures & suites | reserved_profiles removed from fixtures/TRUNCATE; merge test + verbatim helper retired (sealed one-time history); audit script section removed |
| **Migration `20260610100016`** | `profiles.legacy_reserved_profile_id` populated from the bridge (lossless 1:1, unique-indexed) → `DROP TABLE reserved_profiles CASCADE` → legacy `(podcast_id, x_handle, email)` unique retired (mirror-checked). v1 RPC dedupe is SELECT-based — unaffected. |
| `research/[profileId]` | legacy rp ids translate via `legacy_reserved_profile_id` |
| Link builders | nominations list/share modal, recent votes, engage rally + recommended steps emit slug-first guest URLs (`slug ?? handle`); remaining handle-based builders ride the 308 |
| `supabase/seed.sql` | rp seed block converted to reserved `profiles` rows (29 user-duplicated handles removed; ON CONFLICT guard) |
| `CLAUDE.md` | Key Tables reflects the consolidated identity model |

**The consolidation is complete: zero references to `reserved_profiles` remain in schema, RPCs, app code, fixtures or seeds (historical migrations excepted).**
