# People identity: audit (2026-10-16)

Every place that uses `x_handle` or `username` as a person's identity, measured on
`arch/revision-sweep` @ 5789f6d50 against the rule in [architecture.md](architecture.md) (CLAUDE.md §3
rule 17). No fixes here: other packages are converting these files; this is the list they work from.
Debt: [tech-debt.md](../../tech-debt.md) (S1, "People keyed by X handle / username").
File paths were updated after the services sweep (2026-10-16): a deleted file shows its new home
("was …"); "off the list: recheck" marks a row whose new home is not on the `peopleByHandle` list.

## Summary

| Class | Rows | Files |
|---|---|---|
| Violations, live code (Tables 1–3: app/, lib/, services/, utils/, admin, hooks and components reached from `app/`) | 92 | about 120 |
| Violations, ops-runner/src (Table 5; 8 fixed 2026-10-16) | 1 | 1 |
| Violations, schema: a migration first (Table 4) | 8 | 15 tables + 1 trigger |
| Violations, legacy code unreached from `app/` (Table 6: dead, or the offline `/admin` in `legacy/to-port`) | 4 grouped | 85 |
| Allowed: X-sourced lookups | 7 | 11 (+ 3 X-post tables) |
| Allowed: legacy `username` link resolution | 3 | 3 |
| Allowed: free-text search (D2) | 2 | 4 |
| Misleading names (a slug carried as `xHandle`) | 3 | 4 route folders + 1 file |

Rows group a file's lines (or a feature's files) when they share one fix; a row marked
"violation, name" or "legacy username + violation" is counted once, under its first class.

- **Guard:** the query matches (supabase-js, PostgREST filter strings, Drizzle, raw SQL) and the
  `username` profile inserts are build-enforced by `peopleByHandle` (`scripts/boundaries.js`): 21 files (2026-10-16, after close-lists A, B and C)
  in the shrink-only list (59 when measured) (`eslint.allowlists.json` `peopleByHandle`), 6 in `peopleByHandleAllowed`
  with a reason each. URLs, keys, maps and analytics are not machine-checkable; they live in this list.
- **Worst offenders by traffic:** the landing (`lib/load-delphi-landing.ts`, home page), the shared
  discovery joins on `topics.speaker_x_handle`, the nominate flow (`lib/nominate/liveData.ts`), the
  profile page's speaker loaders, and `resolveNomineeIdentifier`, which nine API routes and six
  services use to accept a handle wherever a slug belongs.
- **The database writes `username` itself:** trigger `update_profiles_username`
  (`supabase/migrations/20250723213657_refine_profiles_speakers_activity.sql:734`) sets it on every
  profile insert, reserved people included, from the handle or the name. App code that writes or clears
  `username` is working around it.

**Decisions needed (engineer):**
- **D1. Legacy handle URLs.** Old `/podcasts/<show>/guests/<handle>`, `/profiles/<handle>`,
  `/c/<handle>` and the API segments still resolve a handle. Recommendation: one redirect resolver in
  `services/profiles` (308 to the slug, like `username`), added to `peopleByHandleAllowed`; every other
  reader takes a slug only.
- **D2. Search.** Free-text people search matches the shown handle ("@naval") and returns profile ids.
  Recommendation: allowed (it finds candidates; it never identifies). Listed as allowed until decided.
- **D3. The `username` trigger.** Recommendation: a migration limiting it to `profile_type = 'user'`.

## Fix order

1. Page loaders, links and URLs (Table 1), highest traffic first: landing, nomination, profile,
   nominate, catalyst page.
2. Services (Table 2), after the schema rows they depend on (Table 4).
3. Admin (Table 3; the lead reviews admin-tool changes).
4. ops-runner (Table 5).
5. Legacy code (Table 6): deleted with its folder or converted on port, never fixed in place.

Classes: **violation**; **X-sourced** (allowed: the handle comes from X); **legacy username**
(allowed: an old `/profiles/<username>` link resolves to a slug); **search** (allowed, D2);
**display** (read and shown only); **name** (a slug carried under a handle's name).

## Table 1. Page loaders, links and URLs

| File:line | What | Class | Fix |
|---|---|---|---|
| `app/(app)/podcasts/[slug]/guests/[xHandle]/` | The route segment is named `xHandle` but carries the nominee slug (handle URLs 308) | name | Rename to `[nomineeSlug]` with `routes.ts`, the route doc and the API segments below |
| `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/loaders.ts:114,121` | `nomineeSlugByHandle` (`"use cache"`, keyed by the handle) reads `profiles.x_handle` to 308 a handle URL | violation | The single D1 resolver, or removed |
| `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/pageModel.ts:100,101` | `canonicalHref` / `pagePath` built from `routeParams.xHandle` (the slug segment) | name | Rename with the segment |
| `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/actions.ts:85,119` | Rally and inviter rate-limit buckets keyed by the handle or a slug-or-handle key | violation | Key by `podcastId:nomineeProfileId` |
| `app/(app)/podcasts/[slug]/guests/[xHandle]/_lib/gapLoaders.ts:355` (now `services/nominations/recent.ts`) | Dedupe key falls back to `x_handle` | fixed (close-lists A, 2026-10-16) | Grouped by `(podcast_id, nominee_profile_id)` only |
| `app/(app)/podcasts/[slug]/_lib/loaders/nominations.ts:144` | Nomination metadata mapped by lowercased handle | fixed (close-lists A, 2026-10-16) | The board reads `listPodcastNominations`, whose status and tags join on `nominee_profile_id` |
| `app/(app)/podcasts/[slug]/_components/sections/LeaderboardSection.tsx:267` | Guest link `slug ?? xHandle` | violation | Slug only (every ranked nominee has one) |
| `app/(app)/podcasts/[slug]/_components/islands/dialogs/VotersDialog.tsx:244` | Guest link from the handle | violation | Slug |
| `app/(app)/podcasts/[slug]/_components/hero/HeroSection.tsx:232` | React key `user.handle \|\| name` | violation | Key by profile id |
| `app/(app)/profiles/[slug]/_lib/loaders.ts:86` | Old `/profiles/<username>` resolves to the slug | legacy username | Keep (the rule's one `username` read) |
| `app/(app)/profiles/[slug]/_lib/loaders.ts:90` | Old `/profiles/<handle>` resolves by `x_handle` | violation | D1 resolver |
| `app/(app)/profiles/[slug]/_lib/loaders/speaker.ts` (now `services/campaigns` `listSpeakerCampaigns`) | Speaker campaigns read `campaign_speakers` by handle; the loader keys its cache by the handle | violation, moved (2026-10-16: the read is the campaigns service, on the list; the loader left it) | `campaign_speakers.profile_id` (a migration) |
| `app/(app)/profiles/[slug]/_lib/loaders/viewer.ts` (now `services/topics` `listShapedPodcasts`) | The viewer's topics and topic votes for a speaker matched on `speaker_x_handle` | violation, moved (2026-10-16: the read is the topics service, on the list) | `topics.speaker_profile_id` |
| `app/(app)/profiles/[slug]/_lib/actions.ts:94` | Campaign vote state rate-limited by `profileKey` (slug or handle) | violation | Slug |
| `app/(app)/profiles/[slug]/_components/hero/SpeakerHero.tsx:173,179` | UI switched on hard-coded handles (`LILY_HANDLE`, `"saylor"`) | violation | Compare the profile slug to a slug constant |
| `app/(app)/profiles/[slug]/_components/islands/DonateToCampaign.tsx:18` | Analytics names the speaker by `x_handle` only | violation | Add `profile_slug` (handle as an extra prop only) |
| `app/(app)/profiles/[slug]/_components/islands/dialogs/AddFavoriteDialogs.tsx:347` | React key `speaker.x_handle` | violation | Profile id |
| `app/(app)/profiles/[slug]/edit/_components/UserSettingsForm.tsx:224,230` | Settings looks up a reserved profile by a typed handle (claim prompt) | violation | Claim only through X sign-in (`services/auth/profiles.ts` already merges) |
| `app/(app)/(home)/_components/landing/DataSections.tsx:343,634`, `Landing.tsx:106` | React keys by handle | violation | Profile id or slug |
| `app/(app)/home/_components/dashboard/lib/fanDataLogic.ts:339` | Dashboard rows keyed `show\|handle` | violation | `podcastId:nomineeProfileId` |
| `app/(standalone)/c/**` (`_lib/actions.ts:38,71,81`, `_lib/render.tsx:121`, `_components/islands/ClaimBar.tsx:70,71,140-197,186,215,238`) | The catalyst page `/c/<handle>`: the person found by handle (`services/catalysts/page.ts:85`), session storage keys, "viewer is the catalyst" and every `catalyst.*` capture keyed by the handle | violation | `/c/<slug>` (handle URLs 308, D1); keys and captures by profile id/slug; the claim itself stays X-sourced |
| `app/(standalone)/nominate/_lib/data.ts:102,240` | Pair keys and guest links `slug \|\| handle` | violation | Slug |
| `app/(standalone)/nominate/_components/islands/NextUpDeck.tsx:73` | Deck key `handle-show` | violation | Profile id |
| `app/(standalone)/sponsors/_lib/loaders.ts:37`, `about-us/_lib/loaders.ts:83,100`, `podcasters/_lib/loaders.ts:91` | Guest links and dedupe keys `slug \|\| xHandle`; about-us matches topics to a pair by handle | violation | Slug; `speaker_profile_id` |
| `app/_shared/lib/browseCards.ts:27,111` | Guest key and link `slug \|\| xHandle` | violation | Slug |
| `app/_shared/lib/recommendedDeck.ts:42`, `app/_shared/onboarding/useRecommendedNominations.ts:23` | Deck dedupe key and request key from handles | violation | Profile ids |
| `app/_shared/lib/hiddenNominations.ts:64` | A hidden guest matches by id, slug or handle | violation | Id or slug |
| `app/_shared/onboarding/OnboardingFlow.tsx:562,914,1487` | Speakers keyed and deduped by `x_handle` | violation | Profile id |
| `app/_shared/sections/saylor/load.ts` | Spotlight read by a hard-coded handle (`SPOTLIGHT_HANDLE`), votes counted by `ilike x_handle` | fixed (2026-10-16) | The card is about the page's own person: counted by `nominee_profile_id` (`getNominationCounts`), shown from the page's profile row; off the list |
| `app/_shared/sections/voices/load.ts:68,72` | Falls back to `x_handle` when the subject has no profile id | violation | Profile id only |
| `app/_shared/sections/shape/load.ts:148,190`, `ShapeSection.tsx:105` | `"use cache"` totals keyed by `speakerXHandle`; speaker names by a handle list; guest link from the handle | violation | `speaker_profile_id`; slug links |
| `app/_shared/sections/play/islands/BoardVoteGlow.tsx:50`, `play/spin/SharePanel.tsx:174`, `play/swipe/ShareSheet.tsx:147` | "My vote" matches by slug or handle; React keys by handle | violation | Slug / profile id |
| `app/_shared/islands/dialogs/ActivityFeedDialog.tsx:87` | Guest link from the handle | violation | Slug |
| `app/_shared/share/shareContext.ts:47` | The share URL built from `xHandle` | violation | Slug |
| `app/_shared/share/shareTemplatesAction.ts:19`, `lib/nominate/liveData.ts:521,616` | Share-template and catalyst URLs take "slug or legacy handle" | violation | Slug |
| `app/_shared/votes/effects.ts:24` | `afterNewVote` seeds taxonomy with the nominee's handle | violation | Pass `nomineeProfileId` |
| `legacy/app-router/api/sitemap-speakers.xml/handler.ts:58,63,83` | Speaker metrics keyed by handle or username | violation | Profile id |
| `legacy/app-router/api/llms-full.txt/handler.ts:34` | Profile links `/profiles/<handle>` | violation | Slug |
| `app/api/v2/podcasts/[id]/nominations/[xHandle]/**` (10 handlers), `guests/[xHandle]/share-templates`, `speakers/[xHandle]/nominations` | Segment is "slug or legacy handle" through `resolveNomineeIdentifier`; the videos handlers (`videos/handler.ts:38,253`, `feature:68`, `moderate:91`, `status:80`) fall back to `ilike x_handle` | violation, name | Slug only (D1 for old callers); rename the segment when the route is next touched |
| `app/api/v2/product/nominations/[slug]/[handle]/route.ts`, `seeding-status/route.ts` (`services/admin/product.ts`) | Partner API addressed by (show slug, X handle): the orchestrator's contract | allowed (outside contract, P8 2026-10-16) | Kept: the handle is resolved to a profile once at the route boundary (`resolvePerson`) and everything after is keyed by `nominee_profile_id`; the response's `x_handle` is the contract |
| `services/seeding/overview.ts` `legacyNominationPageId` (`product/seeding/overview`) | A nomination page's `page_id` is the retired RPC's id, derived from the nominee's X handle | allowed (outside contract: the orchestrator's legacy page id, engineer 2026-10-16) | Kept for the response only; pages are keyed by `(podcast_id, nominee_profile_id)`. Pinned against the RPC on PGlite; moving it needs an orchestrator change (`docs/tech-debt.md` [S3]) |
| `legacy/app-router/api/v2/profiles/[username]/handler.ts:31,172` | Profile by `username` | legacy username | Keep only as the legacy redirect |
| `legacy/app-router/api/v2/profiles/[username]/handler.ts:40,202` | Then by `x_handle` | violation | D1 / slug route |
| `app/api/v2/profiles/handler.ts` → `services/auth` `linkClaimedXHandle` (2026-10-16) | The kept route takes a typed handle, folds the profile holding it and captures its earlier votes on that unproven handle | **fixed (2026-10-16): route retired to `legacy/app-router`, variant deleted** | Only an X-proven handle (X sign-in) may claim or capture; the route has no live caller ([auth tech debt](../auth/tech-debt.md) S2) |
| `legacy/app-router/api/v2/embedded-media/handler.ts:64,74,199` | Media counted and filtered by `x_handle` | violation | `nominee_profile_id` |
| `legacy/app-router/api/v2/podcasts/[id]/boost-history/handler.ts:63`, `boost-summary/handler.ts:75` | Column picked by a ternary: `x_handle` when no profile id | violation | Require `nominee_profile_id` |
| `legacy/app-router/api/v2/podcasts/[id]/pledge-leaderboard/handler.ts:83` | Profile by handle when no id | violation | Require the id |
| `legacy/app-router/api/v2/nomination-shares/handler.ts:52,79,126` | The share row is written and resolved by `x_handle` (the table's identity index is on the handle, Table 4) | violation | Write `nominee_profile_id`; after the migration |
| `lib/load-delphi-landing.ts:144,211,419,518,658,723,747,762,778` | The landing (home): links, groupings and 7-day vote keys by handle; supporter words by `ilike x_handle`; hidden actors by `username`; names by handle variants | violation | Profile ids for keys and reads, slugs for links, the hidden list as profile ids |
| `legacy/pages-router/lib/load-explore-delphi.ts:77,108,186,213` | Explore: profiles by handle, links `slug \|\| handle` | violation | Ids; slugs |
| `legacy/pages-router/lib/load-speakers.ts:65,86` | Featured speakers by a hard-coded handle list | violation | A slug list |
| `lib/landing/logic.ts:277`, `lib/landing/trendingLogic.ts:35,117` | Landing keys by handle; categories looked up per handle | violation | Profile id / slug |
| `lib/nominate/liveData.ts:241,292,351,555,735,740` | Nominate flow: API reads by `?x_handle=`, rows keyed by handle | violation | Slug / profile id |
| `lib/nominate/voiceUpload.ts:40,81` | Video upload URL by handle | violation | Slug segment |
| `services/discovery/feeds.ts` (was `lib/nomination/nominationActivity.ts:121,206,221`) | Activity lookup falls back to `podcast:handle` keys | violation | Profile ids |
| `lib/pledging/nominationTotals.ts:329` | Totals key falls back to the handle | violation | Profile id |
| `lib/podcast/v3Mappers.ts:316` | Voter key `id ?? x_handle` | violation | Id |
| `lib/notifications/notificationCopy.ts:545` | Copy and link from `metadata.x_handle` | violation | Metadata carries the profile id/slug |
| `lib/share-templates/data/boardFacts.ts` (deleted: the draw reads `services/nominations`), `data/liveData.ts:87,136-138`, `heroCarousel.ts:41` | Share-card facts fetched by `?x_handle=` and `/speakers/<handle>`; carousel links by handle | violation | Slug / profile id |
| `services/spin/pool.ts:146,159`, `lib/spin/flowCopy.ts:124` | The spin pool (authored by handle or slug) matched to profiles by handle | violation | The pool lists slugs |
| `utils/utils.ts:533,940` | `getGuestUrl` builds `/guests/<handle>`; upload names by handle | violation | Slug |
| `hooks/useNominationVideos.ts:74,94,120,143,168`, `hooks/usePledges.ts:490,519,553,571` (reached from `app/`) | API URLs by handle or slug-or-handle key | violation | Slug |
| `hooks/usePodcastActivity.ts:54` | Activity filtered by `speaker_x_handle` | violation | `speaker_profile_id` |
| `components/nomination/EditNominationLayoutModal.tsx:189` (reached) | Nomination API URL by handle | violation | Slug |
| `app/(app)/_components/shell/islands/SearchOverlay.tsx:335,467`, `app/(standalone)/spin/_components/dlogosSearch.ts:78`, `app/_shared/lib/searchRows.ts:44,48,72` | Search sends `x_handle` for an `@` query; rows parse the shown handle | search | D2 |

## Table 2. Services

| File:line | What | Class | Fix |
|---|---|---|---|
| `services/profiles/resolve.ts:39` | Person resolver: slug, then handle | violation | Slug only |
| `services/profiles/address.ts:33` | Profile route gate matches slug, `username` and `x_handle` | legacy username + violation | Keep slug + username; handle per D1 |
| `services/catalysts/page.ts:85` | `findCatalystPerson`: `/c/<identifier>` by handle | violation | By slug |
| `services/catalysts/profiles.ts:109` | Find the reserved profile of an X author (invite, research) | X-sourced | Keep |
| `services/catalysts/profiles.ts:156` | Writes `username` for a reserved person created from X | violation | Do not write it (and D3 for the trigger) |
| `services/catalysts/claim.ts:65` | The claim matches every profile holding the proven handle | X-sourced | Keep (allow-list) |
| `services/auth/profiles.ts` (was `services/auth/deep.ts:114,127,329,365`) | X sign-in finds and merges the profile holding the proven handle | X-sourced | Keep (allow-list) |
| `services/votes/import.ts:122,123,131,229` | Votes imported from X posts: voters and nominees by handle | X-sourced | Keep (allow-list) |
| `services/discovery/featured.ts:19,33` | Featured pins (`explore_featured_nominations`, no profile id column) joined to profiles and votes by handle | violation | Table 4 migration, then join on the id |
| `services/discovery/landing.ts:35,65,136,157` | Hidden actors by `username`; topics joined to the nominee on `speaker_x_handle` when `speaker_profile_id` is null; subject input carries `xHandle` | violation | Hidden list as ids; backfill `topics.speaker_profile_id` and drop the fallback |
| `services/discovery/rankings.ts:265` | Same topics fallback join | violation | As above |
| `services/topics/reads.ts:58,169` | Topic filter `speakerXHandle`; speaker names by handle | violation | `speakerProfileId`; names by id |
| `services/discovery/showcase.ts` (was `services/showcase/reads.ts:185`) | Topics by `speakerXHandle` | violation | `speaker_profile_id` |
| `services/media` (was `services/embeddedMedia/index.ts:30,50,52`, off the list: recheck) | Resolves the speaker, then counts media by `x_handle` | violation | Count by `nominee_profile_id` |
| `services/notifications/enrich.ts:53,117` | Notification metadata names people by handle | violation | Writers store profile ids (Table 4: the milestone index is on `metadata->>'x_handle'`) |
| `services/search/index.ts` (was `services/nominationSearchService.ts:160,247,430`) | Aggregates signatures by `ilike x_handle`; profiles by handle | violation | Group by `nominee_profile_id` |
| `services/favorites/speakers.ts` (was `services/speakerFavorites/index.ts:171,183,197`) | Legacy favorites by handle; metrics and speakers mapped by handle | violation | Backfill `speaker_profile_id`; map by id |
| `services/votes` (was `services/voteStatus/index.ts:104,170,173,190,231`, off the list: recheck) | Vote status items keyed by `x_handle` (or the id) | violation | Profile id only |
| `services/seeding/autoseed.ts:80`, `services/seeding/taxonomy.ts` (was `services/seeding/taxonomySeed.ts:37`, off the list: recheck) | Existing AI topics found by `speaker_x_handle`; seed requests carry the handle | violation | `speaker_profile_id`; `profile_id` |
| `services/pledges` (was `services/pledgeStats/index.ts:74`, off the list: recheck), `services/pledges` (was `services/pledgeStats/nominationPage.ts:33`, off the list: recheck) | Handle fallback when no profile id | violation | Require the id |
| `services/pledges/beneficiary.ts:37` | Slug, then handle | violation | Slug |
| `services/boosts/checkout.ts:13,100,154` | Checkout input `x_handle`, guest by handle, return URL by handle | violation | Profile id in, slug out |
| `services/boosts` (was `services/boostSummary/index.ts:16`, off the list: recheck) | Input `xHandle` | violation | Profile id |
| `services/campaigns/index.ts:20,39` | Campaign speakers by `ilike x_handle` from a `username` input | violation | `campaign_speakers.profile_id` |
| `services/discovery/activity.ts` (was `services/profileActivity/index.ts:269,279`) | Profile by `username`, then handle | violation | Slug / id (username only via the legacy redirect) |
| `services/discovery/activity.ts` (was `services/globalActivity/index.ts:123,235,266`) | Hidden actors by `username`; nominee names by handle variants | violation | Ids |
| `services/nominations/pageViews.ts` (was `services/nominationPageViews/index.ts:12`, off the list: recheck) | Page views keyed `{ podcastId, xHandle }` | violation | `nomineeProfileId` |
| `services/nominations` (was `services/podcastNominations/index.ts:32,75,421`, off the list: recheck) | Filter input `x_handle`; status mapped by handle | violation | Profile id |
| `services/discovery/rankings.ts` (was `services/hottestNominations/index.ts:160`) | Dedupe key `handle::podcast` | violation | `nominee_profile_id` |
| `services/spin/scope.ts:182`, `services/spin/pool.ts` (was `services/spin/research/prod.ts:93,97`) | Spin pool speakers matched to profiles by handle | violation | Pool by slug |
| `services/search/index.ts` (was `services/profileSearch/index.ts:86,93`) | Free-text search on the shown handle | search | D2 (allow-list) |
| `services/pledges` (was `lib/pledging/service.ts:217,1695,1700,1783`, off the list: recheck) | Money internals: guest and speakers by handle | violation | Profile ids (the engine is on Drizzle now) |
| `lib/nomination/seo.ts:106`, `lib/catalysts/copy.ts:39`, `services/*/rows.ts` name helpers | `twitter:creator` meta, name fallbacks | display | Keep |

## Table 3. Admin (Admin Hub and the admin ops modal; the lead reviews)

| File:line | What | Class | Fix |
|---|---|---|---|
| `components/admin/sections/registry/nomination/_shared.ts:12,30,33,43`, `sections/promptPaste.ts:23`, `registry/speaker/_seedShared.ts:15,36`, `registry/speaker/whatPeopleSaying.ts:23` | The ops modal's context and API calls keyed by `x_handle` | violation | `profile_id` + slug |
| `services/seeding/saves.ts` (was `services/admin/runSaveJob.ts`), `services/opsRunner/client.ts:128,164` | Save and seed job context requires `x_handle` | violation | `profile_id` (ops-runner side in Table 5) |
| `services/seeding/saves.ts` `platformProfileId` (used by `authorFor` and ops-runner) | The platform seeder found by its own X account (`@dlogosxyz`) | allowed (X-sourced, `peopleByHandleAllowed`) | Kept: its id and slug differ per environment. One lookup since 2026-10-16 (ops-runner's `username = 'dlogosxyz'` copy is gone) |
| `services/seeding/overview.ts`, `services/admin/hub/seeding.ts`, `services/admin/hub/hosts.ts` (P8) | The tracker's nomination pages were keyed `(podcast_id, x_handle)`; the checklist had handle fallbacks; the host form takes a typed handle | fixed (P8, 2026-10-16) | Pages keyed `(podcast_id, nominee_profile_id)` and linked by slug; the checklist matches by profile id only; the host form's handle is X data on the person P4's `createHostProfile` makes |
| `services/podcastHosts/index.ts:114,129` | "Add host" dedupes on a typed handle and links that profile | violation | Pick a profile (search, by id); create from X only |

## Table 4. Schema (a migration first; preview branch, never Staging/Production directly)

| Table / object | What | Class | Fix |
|---|---|---|---|
| trigger `update_profiles_username` | Writes `username` on every profile insert (reserved too) and on handle/name changes | violation | D3: limit to `profile_type = 'user'` |
| `nomination_shares` | `x_handle NOT NULL`; identity index `uq_nomination_shares_identity` on the handle | violation | Index on `nominee_profile_id`; handle nullable |
| `nomination_videos`, `nomination_email_history` | `x_handle NOT NULL` (an X-less nominee cannot have one) | violation | Nullable; read by `nominee_profile_id` (email history: add it) |
| `podcast_nomination_metadata`, `speaker_favorites` | Unique keys on `(podcast_id, x_handle)` / `(profile_id, x_handle)` | violation | Unique on the profile id columns (backfilled) |
| `explore_featured_nominations`, `nomination_email_templates`, `nomination_custom_share_templates`, `campaign_signatures`, `campaign_social_feed_config` | Keyed by `x_handle`, no profile id column | violation | Add `nominee_profile_id`, backfill, switch readers |
| `topics.speaker_x_handle` | Rows with a null `speaker_profile_id` force handle fallback joins | violation | Backfill `speaker_profile_id`; readers drop the fallback |
| `notifications` | Milestone unique index on `metadata->>'x_handle'` | violation | Key milestones by the nominee's profile id |
| `podcast_nomination_votes`, `petition_*` | Handle-keyed, deprecated / legacy | violation | Dropped with their features |
| `kol_moments`, `campaign_social_moments`, `tweets` | X posts keyed by the author's handle | X-sourced | Keep |

## Table 5. ops-runner/src

ops-runner moved onto the app's services on 2026-10-16 (series step 5); its query rows went with the
copies they lived in.

| File:line | What | Class | Fix |
|---|---|---|---|
| `people/profileResolver.ts:23` | Find the profile of an X account before creating it from Apify | X-sourced | fixed: the campaign guest by handle is `catalysts.findOrCreateCatalystProfile` (X-sourced, allowed there); the file is gone |
| `people/profileResolver.ts:60,62` | Inserts reserved profiles with `username` | violation | fixed: `profiles.findOrCreatePerson` writes no `username` |
| `people/profiles.ts:27` | `getProfileByXHandle`, generic | violation (generic door) | fixed: gone; catalyst resolution (X-sourced: the model's handle, checked on X) looks up through `profiles.resolvePerson` |
| `people/nominationSignatures.ts:50,74` | Platform profile by `username = 'dlogosxyz'`; nominee falls back to the handle | violation | fixed: `seeding.platformProfileId`; the vote is `votes.castPublicVote` on the nominee's profile id |
| `campaigns/seeding/hydrateVariables.ts:404,407` | Profile by `x_handle` when no `profile_id` | violation | fixed: rows by profile id (`seeding.getSeedProfile`); a handle-only context from the outside caller is resolved to the id once (`resolvePerson`) |
| `campaigns/seeding/runCampaignSeeding.ts`, `queue/jobs/seedingEnsure.ts` | Seeding context carries `x_handle` | display | Keys are profile ids; the handle is prompt text only |
| `services/writes/policy.ts:84,90,100,106,112` | Admin writes may match rows on `x_handle` / `speaker_x_handle` | violation | Open: the outside caller (`services/opsRunner` `submitWrite`) still sends them (rule 14); drop from `matchableColumns` once it sends ids |
| `services/polls/write.ts:41` | A person matched by a name or `username` token | violation | fixed: `polls.linkPollOptions` matches names only (`services/polls/generation.ts`) |
| `campaigns/vote/index.ts` | The campaign guest is configured as an X handle | X-sourced | Kept: Airtable names the guest's X account; it becomes a profile id at once |

## Table 6. Legacy code unreached from `app/` (grouped)

Fixed by deletion or on port (CLAUDE.md §3 rule 1), never in place.

| Files | What | Class | Fix |
|---|---|---|---|
| Dead: `legacy/pages-router/lib/load-profiles.ts` (deleted 2026-10-21: `components/profile/UserSettingsForm.tsx`; 2026-10-16: `services/nomineeProfileService.ts`, `utils/captureUnconfirmedVotes.ts`, `utils/seedNomination/` (all of it), `lib/notifyBulkVoteImport.ts`, `lib/social-feed/nominationContext.ts`'s loader) | Profile and nomination lookups by handle / username | violation | Delete at zero callers |
| Offline `/admin` (`legacy/to-port`): `components/admin/{AddSignaturesForCampaign,AddTopicsDialog,AddVotesForNomination,BulkNominationsTool,NominationsAdminSection,PodcastNominationsTool,SetHostsPodcastModal,NominationSeedingSection,WhyThisMattersGeneratorSection}.tsx`, `socialFeed/MomentDraftPanel.tsx` | Search params, API URLs, keys and matches by handle; `SetHostsPodcastModal` links `/profiles/<username>` | violation | Convert on port (Admin Hub, by id) |
| Legacy components (39 files: `components/{KOLSearch,RecentVotes,SpeakerLookup,FeaturedSpeakerHero,AtomicTopics,SharePetitionButtons}.tsx`, `components/{explore,nomination,podcast,campaign,dwarkesh,browse-delphi,petition,pledges,prototypes}/**`, `components/ui/molecules/SpeakerSearchCombobox.tsx`) | Guest links, API URLs, React keys and matches by handle | violation | Delete or convert on promotion |
| Legacy hooks (26 files: `hooks/{useHostProfiles,useKOLMoments,useKOLFavorite,useNominationSignatures,useNominationVideoUpload,useNominationWhatPeopleAreSaying,useNomineeVoters,usePodcastNominationVotes,usePodcastNominationVotesCount,usePodcastNominations,usePodcastSignaturesCount,useProfileSearch,useQuickVote,useSpeakerCampaigns,useSpeakerNominations,useSpeakerStats,useSpeakerTopFans,useCatalystRally,useNominationCustomShareTemplates,useAutoSeedMissingInfo,useEmbeddedMedia,useTopicEngagement,usePodcastPledgeStats}.ts`, `hooks/queries/*`), `utils/swrKeys.ts`, `utils/slackFormatters/nominationSignature.ts`, `lib/nomination/postNominationSignature.ts` | API URLs, SWR keys and analytics by handle (`usePodcastNominationVotes` sends `nominee_x_handle` only) | violation | Delete with SWR / on conversion |

## Display-only (not itemised)

Reading or showing `x_handle` (the "@handle" under a name, an X profile link, `twitter:creator`,
name fallbacks) and the analytics that carry it next to a profile id or slug (`useShare`,
`quickVoteCreated`) are allowed and not listed: 3,239 lines in 631 files (tests aside) mention `x_handle` /
`xHandle` / `username`; the rows above are the ones that identify a person by them.
