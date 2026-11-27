# Audit: surfaces still keyed exclusively on `x_handle` (post-consolidation)

> Generated 2026-06-11 on `hotfix/profiles-consolidation-bugs`. The 2026-06 profiles
> consolidation (phases 0–8) made `profiles` the single identity table — canonical
> `slug`, optional `x_handle` (NULL = X-less nominee) — and gave nearly every
> nomination-content table a `nominee_profile_id`/`speaker_profile_id` FK kept
> coherent by sync triggers. **The remaining debt is overwhelmingly in readers and
> writers** (API routes, RPC parameters, client hooks, infra) that still filter by
> handle text, plus three tables that never got the FK at all.
>
> Classification:
> - **[HANDLE-ONLY]** — no profile-id path; broken or unaddressable for X-less nominees
> - **[DUAL]** — both keys exist (or identifier is resolved); works, but handle path is tech debt
> - **[MODEL]** — the pattern the rest should converge on

## 0. The model pattern (already correct)

| Surface | Pattern | Where |
|---|---|---|
| Signatures API (GET/POST/DELETE) | `resolveNomineeIdentifier()` → filter `nominee_profile_id` | `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts:194,228` |
| what-people-are-saying | resolve → `topics.speaker_profile_id` | `.../what-people-are-saying.ts:72,86` |
| Profile lookup | username → x_handle → slug fallback chain | `pages/api/v2/profiles/[username]/index.ts:119-179` |
| Guest page client identity | `deriveNomineeXHandle()` / `nomineeIdentifier` | `utils/deriveNomineeXHandle.ts`, guest page `index.tsx` |
| Engage vote post | `slug ?? handle` identifier | `components/engage/postNominationSignature.ts:52-55` |

## 1. Tables with NO profile-id path at all — need schema migrations first

| Table | Key today | Status | Notes |
|---|---|---|---|
| `nomination_sponsors` | `(podcast_id, x_handle)` | [HANDLE-ONLY] ☐ | No `nominee_profile_id` FK; not covered by `tg_sync_content_nominee_profile`. Read/written by public `guests/[xHandle]/sponsor.ts:50` and admin `admin/podcasts/[id]/guests/[xHandle]/sponsor.ts:62` |
| `nomination_custom_share_templates` | unique `(podcast_id, x_handle, slot)` | [HANDLE-ONLY] ☐ | No FK; admin `share-templates/[slot].ts:67`, `scripts/seed-saylor-share-templates.ts:66` |
| `campaign_social_moments` | `(podcast_id, x_handle)` | [HANDLE-ONLY] ☐ | `pages/api/v2/admin/social-feed/index.ts:36,49` |
| `podcast_nomination_votes` | `x_handle` (no FK ever added) | deprecated ☐ | Slated for drop; do NOT migrate — delete. Note `call_image_generator_for_podcast_nomination` trigger still attached (migration `20260610100012`) |

## 2. RPCs still keyed by a handle parameter (no profile-id/slug param)

| RPC | Latest def | Filter | Status |
|---|---|---|---|
| `get_topics_with_stats` | `20260401000002` (+`20260610100006` ctx) | `LOWER(t.speaker_x_handle) = LOWER(p_speaker_x_handle)` | [HANDLE-ONLY] ☐ — X-less speakers unreachable; `speaker_profile_id` exists on table |
| `increment_nomination_page_views` / `get_nomination_page_views` | `20260107213233:18-62` | `ON CONFLICT (podcast_id, x_handle)` / `LOWER(x_handle)=...` | [HANDLE-ONLY] ☐ — NULL handle also breaks the conflict key (dup rows) |
| `get_podcast_nomination_votes_count` | `20260313000001:336` | reads `nomination_signatures` ✅ but filters/`DISTINCT`s `ns.x_handle` | [HANDLE-ONLY param] ☐ — all X-less nominees collapse to one NULL bucket in distinct counts |
| `get_nomination_shares_count` | (see `nomination_shares` usage) | `p_x_handle` | [HANDLE-ONLY param] ☐ — table is DUAL |
| `get_user_by_x_handle` | `20260610100015` | `profiles.x_handle =` | [DUAL] ☐ — needs slug/id sibling for X-less KOLs (`pages/api/v2/kols/[xHandle]/index.ts:42`) |
| `get_kol_activity_feed` | `20260610100007` | normalizes handle → profile subquery | [DUAL] ☐ — works only for handled KOLs; called from `profiles/[username]/activity.ts` |
| `get_podcast_nomination_votes` | `20260610100005` | `p_x_handle` normalized join | [DUAL] ☐ — deprecated name, API back-compat only |
| `get_podcast_votes` | `20260610100009` | handle + FK defensive fallback | [DUAL] — acceptable until teardown |

## 3. API routes still filtering raw handle (table already has the FK — reader work only)

| Endpoint | DB filter | File:line | Status |
|---|---|---|---|
| `.../nominations/[xHandle]/metadata` | `podcast_nomination_metadata.x_handle` eq | `metadata.ts:154` | ☐ |
| `.../nominations/[xHandle]/catalysts` | `nomination_catalysts.x_handle` eq | `catalysts.ts:229` | ☐ |
| `.../nominations/[xHandle]/media` | `podcast_nomination_media.x_handle` ilike | `media/index.ts:183` | ☐ |
| `.../nominations/[xHandle]/videos` | `nomination_videos.x_handle` ilike | `videos/index.ts:214` | ☐ |
| `.../nominations/[xHandle]/updates` | `nomination_updates.x_handle` eq | `updates.ts:143` | ☐ |
| `speakers/[xHandle]/nominations` | `nomination_signatures.x_handle` ilike | `nominations.ts:127,218` | ☐ |
| `speakers/[xHandle]/stats` | same | `stats.ts:72` | ☐ |
| `speakers/[xHandle]/top-fans` | same | `top-fans.ts:96` | ☐ |
| `POST nomination-shares` | `nomination_shares.x_handle` upsert | `nomination-shares/index.ts:68` | ☐ |
| `POST nomination-page-views` | RPC `p_x_handle` | `nomination-page-views/index.ts:68` | ☐ (blocked on §2) |
| `GET /api/v2/activity` (global) | `ns.x_handle`, `topics.speaker_x_handle` | `activity.ts:176,197` | ☐ — X-less activity invisible |
| `podcasts/[id]/activity` + assembler | `ilike x_handle` ×3 | `lib/podcast/assembleActivity.ts:46-107` | ☐ |
| Product API snapshot | `profiles.x_handle` eq + sig/topic handle filters | `product/nominations/[slug]/[handle]/index.ts:118-197` | ☐ |
| `share-image/generate` | `profiles.x_handle` eq ×2 | `generate.ts:262,275` | ☐ |
| `boost-checkout` / `boost-summary` / `boost-history` | nominee_profile_id-first; `x_handle` kept as legacy fallback | `boost-checkout.ts`, `boost-summary.ts`, `boost-history.ts` | ☑ 2026-06-11 — id-keyed end-to-end (`20260611120000`: boosts `x_handle` nullable, FK-only trigger branch, 3-arg summary RPC). X-less nominees are boostable; checkout redirects via slug. |
| `guests/[xHandle]/sponsor` (public + admin) | `nomination_sponsors.x_handle` | `sponsor.ts:50` / admin `:62` | ☐ (blocked on §1) |
| admin `share-templates/[slot]` | `nomination_custom_share_templates.x_handle` | `[slot].ts:67` | ☐ (blocked on §1) |
| admin `speakers/[xHandle]/photo`, `hosts-podcast` | `profiles.x_handle` ilike | `photo.ts:160`, `hosts-podcast.ts:75` | ☐ — should resolve slug too |
| admin `social-feed` | `campaign_social_moments.x_handle` | `index.ts:36,49` | ☐ (blocked on §1) |
| `sitemap-guests.xml` | filters out X-less; builds handle URLs | `sitemap-guests.xml.ts:28-42` | ☐ — should emit slug URLs (SEO: handle URLs 308 now) |

## 4. Zod schemas forcing handle-only flows

| Schema | Field | Status |
|---|---|---|
| `CreateTopicSchema` | `speaker_x_handle` only — no `speaker_profile_id` | ☐ `schemas/topic.ts:36-43` |
| `BulkCreateTopicSchema` | `speaker_x_handle` **required** | ☐ `schemas/topic.ts:55-61` |
| `TopicsQuerySchema` | `speaker_x_handle` only | ☐ `schemas/topic.ts:114-120` |

## 5. Client hooks (all send handle to the APIs above — unblock after §2/§3)

`useNominationSignatures`, `useNominationVideos`, `useNominationUpdates`,
`useNominationSharesCount`, `useNominationPageViewsCount` (+`Tracker`),
`useNominationShare`, `useTopics`, `useTopicEngagement`, `usePodcastActivity`,
`useSpeakerNominations` — every one takes an `xHandle`/`speakerXHandle` param and
builds handle-keyed URLs/query params. Migrate signature to a nominee identifier
(slug or profile id) once the API accepts it.

Known live bug independent of migration: `hooks/usePodcastActivity.ts:50`
unguarded `.replace()` on a possibly-null handle. ☐

## 6. Client components / storage keys

| Surface | Issue | Status |
|---|---|---|
| `components/engage/RecommendedNominationsStep.tsx:50` | `.filter(n => !!n.x_handle)` hides X-less nominees entirely | ☐ |
| `components/PodcastCard.tsx:98`, `components/NominationShareModal.tsx:70`, `pages/podcasts/index.tsx:205,632` | guest URLs built from `x_handle` — should be slug-first (handle URLs now 308) | ☐ |
| `components/NominationBoostCard.tsx`, `components/engage/ChangeOrgChipInStep.tsx` | `dlogos.boost.{podcastId}.{nomineeProfileId}` localStorage keys | ☑ 2026-06-11 — id-keyed; card still reads legacy handle keys for pre-migration anon entries |
| `utils/engageStateStore.ts:17,160-165` | `signedKey = podcastId:xHandle` | ☐ |
| `utils/pendingPostSignEngage.ts:21`, `utils/pendingNominationSign.ts:16` | persisted flows keyed by handle only | ☐ |
| Guest page localStorage (`nomination_invite_code_*`, `nomination_signature_*`) | handle-keyed; null for X-less | ☐ |
| `components/AtomicTopics.tsx:126,140` | passes raw `speakerXHandle` prop to `useTopics` — callers must derive | ☐ |
| `components/admin/SetHostsPodcastModal.tsx:106` | handle-keyed admin API call | ☐ |

## 7. Infra / services

| Surface | Issue | Status |
|---|---|---|
| `services/elasticsearchService.ts:615-625` | `transformSpeakerForElasticsearch()` omits `slug` — re-indexed docs lose it; search→guest-page links depend on it | ☐ HIGH |
| `lib/share-templates/storage.ts:35-148` | `getGuestShareImageUrl`/`getSpeakerShareImageUrl`/custom paths are `{handle}`-based storage paths — X-less nominees have no share image address | ☐ (needs path scheme decision: slug paths + redirect/backfill) |
| `lib/admin-share-cards/fetchNominationContext.ts:26-52` | profile + sponsors + votes all by handle | ☐ |
| Edge/trigger fns `call_image_generator_for_podcast_nomination` (`20260610100012`) | defensive handle normalize → profiles | [DUAL] — revisit at teardown |
| `scripts/seed-saylor-share-templates.ts` | handle-keyed one-off | low priority |

## 8. Working as designed — do not migrate, retire at R2 teardown

Dual-keyed tables (FK + trigger-synced canonical `x_handle`):
`nomination_signatures`, `nomination_videos`, `nomination_catalysts`,
`nomination_updates`, `podcast_nomination_metadata`, `podcast_embedded_media`,
`nomination_shares`, `podcast_nomination_research`, `topics`, `podcast_pledges`,
`nomination_boosts`.

Sync triggers pending final teardown (delete only after all readers above are
FK-keyed + one prod release of parity):
`tg_sync_nominee_profile` (signatures, `20260610100003`),
`tg_sync_content_nominee_profile` (7 content tables, `20260610100010`),
`tg_sync_topic_speaker_profile` (topics, `20260610100006`),
`tg_sync_pledge_nominee_profile` / `tg_sync_boost_nominee_profile` (`20260610100008`).

## Suggested sequencing (phase 9)

1. **W1 — schema**: add `nominee_profile_id` FK + backfill + extend sync trigger to
   `nomination_sponsors`, `nomination_custom_share_templates`, `campaign_social_moments`.
2. **W2 — RPCs**: add profile-id params (keep handle params for back-compat):
   topics RPC + schemas (§2, §4), page views, shares count, votes count, KOL feed.
3. **W3 — API readers**: convert §3 routes to the `resolveNomineeIdentifier()` →
   FK-filter [MODEL] pattern; slug-first sitemap.
4. **W4 — client**: hook signatures take nominee identifier; slug-first URL
   building everywhere; storage/cache keys → slug or profile id.
5. **W5 — infra**: ES transform + re-index with slug; share-image path scheme;
   admin share cards.
6. **R2 teardown**: drop `podcast_nomination_votes` (detach its image-generator
   trigger), then retire the sync triggers + legacy handle params.
