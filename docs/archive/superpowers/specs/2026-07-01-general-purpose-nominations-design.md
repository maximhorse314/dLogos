# General-Purpose Nominations (Any-Platform Speakers) — Design

**Date:** 2026-07-01
**Status:** Approved 2026-07-01 (Ankit) — open questions resolved, see §12 Decisions
**Builds on:** `2026-06-10-profiles-consolidation-slug-migration-design.md` (complete: `reserved_profiles` dropped, slugs canonical, `nomination_signatures.nominee_profile_id` NOT NULL with nullable `x_handle`), PR #1599 (`feature/search-overlay-web-people`, open draft), `docs/migrations/2026-06-profiles-consolidation-surface-map.md`.

## 1. Goal

Let a fan nominate **anyone on the internet** — not just people with an X handle — from the canonical "Start a Campaign" flow (navbar → engage modal):

1. **Find** them: local search first; when they're not on dLogos, an AI web search (PR #1599's engine) finds real people with name, headline, image, and social handles across platforms.
2. **Create** them: one click turns a web result into a `profiles` row (`profile_type='reserved'`, x_handle optional, `social_links` populated) — with an image whenever one can be found.
3. **Nominate** them: the existing signature flow (already FK-keyed) works unchanged.
4. **See** them: their guest page renders (today it 404s for X-less profiles), shows their nominations, HD image, and social links.

## 2. Current state — verified findings

The consolidation did the hard identity work; the remaining gaps are read-path, UX, and discovery:

| # | Finding | Where |
|---|---------|-------|
| F1 | Guest page **404s X-less profiles**: slug resolves, but the page requires an x_handle ("can't render through the x_handle-keyed page yet") | `pages/podcasts/[slug]/guests/[xHandle]/index.tsx:861-863` |
| F2 | Page reads are handle-keyed: `get_podcast_nomination_votes(p_x_handle…)`, `get_topics_with_stats(p_speaker_x_handle…)`, signature count `.eq("x_handle")` | same page, RPC defs in `20260610100005` / `20260401000002` |
| F3 | Engage picker **drops `id`/`slug`** on selection — speaker context is `{first_name, bio, image_url, x_handle}` only; an X-less pick can't be posted (`postNominationSignature` throws without slug or handle) | `components/engage/TestVotePicker.tsx:112-119`, `components/engage/postNominationSignature.ts:49-55` |
| F4 | ES speaker docs (`speakers_active`) carry **no `slug`**; `get_user_list` (backing `/api/v2/kols`) returns no slug either — so engage data sources can't supply it | `services/elasticsearchService.ts` (transform ~589-626), `20260610100015` |
| F5 | X-less profiles are invisible in URL builders and lists: `generatePodGuestUrl` returns null without a handle; `RecommendedNominationsStep` filters `!!n.x_handle`; `sitemap-guests.xml` skips them | `utils/utils.ts:908`, `components/engage/RecommendedNominationsStep.tsx:50`, `pages/api/sitemap-guests.xml.ts` |
| F6 | PR #1599 works and merges clean (no DB coupling, deps intact) but is **display-only**: no nominate action, in-memory LRU cache + rate limiter (near-useless per serverless instance), raw-fetch/SWR-era UI, pre-envelope error shapes. Its `image-proxy` UA fix never landed elsewhere | `pages/api/v2/search/web-people.ts` @ `pr-1599-head`, agent review of PR |
| F7 | Server write-path is **already X-less-ready**: `resolveNomineeIdentifier` (slug→handle), FK idempotency, direct-insert path for X-less nominees | `services/nomineeProfileService.ts`, signatures route |
| F8 | Profile creation today is X-only: search self-heal Apify-scrapes handle-like queries (5/min global), inserts reserved profile, indexes to ES. Nothing creates from non-X sources except the one-shot Wikidata import | `pages/api/v2/profiles/search.ts:139-231`, `services/apify.ts` |
| F9 | Images: `profiles.image_url` is hotlinked (pbs.twimg.com / wikimedia) behind `getProxiedImageUrl`; a public `speaker-profile-images` bucket + admin upload exists but is handle-keyed | `utils/imageProxy.ts`, `pages/api/v2/admin/speakers/[xHandle]/photo.ts:92-127` |
| F10 | ES drift: no `deleteSpeaker` — claim/merge flows delete profile rows and leave orphan ES docs; historically orphans also blocked the self-heal path | `services/elasticsearchService.ts`, claim/merge sites, prior incident memory |

Existing assets to reuse: `getOrCreateNomineeProfile` / `resolveNomineeIdentifier`, `reparent_nominee_content(from,to)` (admin merges), `generate_profile_slug` + auto-slug trigger, `profiles.social_links` (`{name,url}[]`, Wikidata convention), `wikidata_metadata` provenance pattern, `web_search`-enabled `utils/claudeClient.ts`, the `p_nominee_profile_id DEFAULT NULL` additive-RPC-param precedent (`20260610100004`).

## 3. Design pillars

1. **Profile-row-first.** A person becomes nominatable by getting a `profiles` row (the consolidation's identity model); ES indexing, pages, and votes all follow from the row. Never render or act on identity that exists only in ES or only client-side (the drift class of bugs, F10/F3).
2. **Slug is the working identifier end-to-end.** Every surface that passes a speaker around (search results, engage context, URLs, query keys) carries `{id, slug, x_handle?}`; x_handle degrades to a display/enrichment attribute.
3. **The server never trusts client-authored identities.** Web-search results are cached server-side; profile creation references a cached result — the client cannot inject arbitrary names/images/links into public pages.
4. **Best-effort images, guaranteed identity.** We persist the best verifiable image at creation (Wikipedia original > validated LLM find > X avatar via existing enrichment); when none exists, initials-fallback renders and admin can upload later. A missing image never blocks a nomination.
5. **Additive, feature-set-per-PR rollout** (house style from the consolidation): each PR ships a testable slice; RPC changes are additive params; no behavior change for X-having nominees.

## 4. Key decisions

### D1. Where discovery lives — engage vote step + SearchOverlay, auto-triggered with dedupe guardrails

- **Chosen (per Q1):** web search **auto-runs** — no button — in the engage vote step (`TestVotePicker`) and the SearchOverlay "From the web" section, both consuming one shared service/hook. Auto-fire is gated hard so it doesn't burn a 7–10s, ~1–2¢ LLM call per keystroke (per Q4, "dedupe requests"):
  - fires only after **local search has settled** and returned fewer than 3 matches;
  - query ≥ 4 chars and user **idle ≥ 1.2s** (vs 300ms for local search);
  - one in-flight request per surface — `AbortController` cancels a superseded query; TanStack cache (long `staleTime`) makes back-and-forth typing free;
  - server side: normalized-query cache hit short-circuits (7-day TTL), per-instance in-flight coalescing (same normalized query concurrently → one LLM call), per-IP 15/min, daily global cap (D9/§9).
- A subtle "Searching the web…" skeleton renders under local results while the call runs, so slow arrival reads as progress, not jank.
- Rejected: explicit button (extra friction for the primary discovery moment), web-search-only-in-overlay (nomination is the point; the canonical flow is engage), a separate "nominate from the web" page (fragments the flow the team just consolidated into the modal).

### D2. When the profile row is created — on selection of a web result

- **Chosen:** Clicking a web-person card (engage) or its Nominate CTA (overlay) calls a create endpoint; on success the engage speaker context receives the real `{id, slug, x_handle?, image_url…}` and the rest of the flow (podcast pick → auto-vote → comment → rally → guest page) is **unchanged**.
- Abandoned selections leave a signature-less reserved profile — the same residue the Apify self-heal and Wikidata import already produce at much larger scale; harmless and GC-able.
- Rejected: create-at-vote-submit (forks `postNominationSignature` and the comment step's reads, holds unvalidated identity client-side through the flow) and eager creation of all results (junk × 5 per search).

### D3. Trust model — server-side cache reference, not client payloads

- Web-search responses are persisted to a `web_people_searches` table (also fixing F6's useless in-memory cache). Each person in the response carries a server-computed `person_key` — a stable hash over the person's normalized name + sorted profile URLs (name-only when the model returned no profiles).
- The create endpoint takes `{search_id, person_key}` and re-reads the person **from the server's own cache row**; expired cache → 410, client re-runs the search. The client never supplies profile fields.
- This is the abuse boundary: without it, a public endpoint would accept arbitrary `{name, image_url, social_links}` for instantly-public pages.

### D4. Dedupe & consolidation — deterministic match, candidate check, admin merge

Per Q3 ("live immediately, but need some consolidations"), duplicates are handled at three layers:

1. **Prevent at create (deterministic):** match by `x_handle` (unique constraint; on conflict return the existing row), else by `wikidata_metadata->>'wikidata_id'` (indexed), else continue.
2. **Prevent at create (candidate check):** before inserting, the create endpoint runs an exact normalized-name lookup (`lower(unaccent(first_name || ' ' || last_name))`) against `profiles`. Hits are returned as `existing_candidates` instead of creating; the UI shows "Already on dLogos — is this them?" letting the user pick the existing profile (it simply becomes the selected speaker) or confirm "No, create new" (`force: true` re-call). UX backstop: local/ES results always render **above** web results, so known people are seen first.
3. **Cure after the fact (admin consolidation):** a service-role admin endpoint `POST /api/v2/admin/profiles/[id]/merge-into` wrapping the existing `reparent_nominee_content(from,to)` RPC + reserved-row delete + ES delete/re-index — surfaced as a "Merge into…" admin action on reserved profiles. Web-created rows are auditable via `web_search_metadata`, so sweeps for dupes are queryable.

Fuzzy/ML entity resolution stays out of scope (tech debt).

### D5. Images — persist at creation to Supabase Storage, HD-aware

- **Search-time (display):** keep PR #1599's enrichment — Wikipedia REST summary thumbnail preferred over LLM-supplied URLs; initials fallback otherwise. Cards render through `getProxiedImageUrl`.
- **Create-time (durable):** resolution order:
  1. Wikipedia `originalimage.source` (same REST summary call — full-res, verifiable),
  2. LLM-supplied `image_url` (server-fetched, content-type whitelist + 5MB cap),
  3. none → `image_url` stays NULL.
  A fetched image is uploaded to the existing public `speaker-profile-images` bucket at `web/{slug}.{ext}` and the **storage URL** goes into `profiles.image_url` (no link rot, no wikimedia rate limits — which already bit once, F6's UA fix).
- If the person has an X handle, the existing `handle_x_profile_lookup` trigger fires the async x-profile-fetcher enrichment; it fills `image_url`/follower count **only when NULL** (fill-NULL-only), so it backstops case 3 without clobbering a stored image.
- No image anywhere → GoldRingAvatar initials render, and admins can upload via the photo endpoint (generalized to slugs in PR 5).
- Rejected: hotlink-only (Wikidata-import style) — cheaper but violates "make sure we have some image" durably; source links die and rate-limit.

### D6. Guest page goes profile-keyed (the F1/F2 fix)

- Additive RPC params, following the `20260610100004` recipe (DROP + CREATE with the old signature dropped, defaults preserve every existing caller):
  - `get_podcast_nomination_votes(p_nominee_profile_id UUID DEFAULT NULL, …)` — when present, wins over `p_x_handle`.
  - `get_topics_with_stats(p_speaker_profile_id UUID DEFAULT NULL, …)` — `topics.speaker_profile_id` exists since `20260610100006`; the RPC just never exposed it.
- `getServerSideProps`: resolve slug → `{id, x_handle?}`, delete the F1 404, key every fetch (nomination, signature count, topics, metadata, media, other-nominees, cross-podcast) by profile id; x_handle-dependent UI (X link, follower count, handle chip) renders conditionally.
- `guestPageKeys` query keys move from xHandle to slug; SSR seeding and hooks stay aligned.

### D7. ES carries slug; X-less docs; delete-sync

- Add `slug` to the speaker document + transform + mapping; `indexSpeaker` accepts null x_handle (doc id is the profile id already). One `full speakers` re-sync after deploy (staging + prod runbooks exist).
- Add `deleteSpeaker(profileId)` and call it at the claim/merge/delete sites that remove profile rows (F10) — closes the orphan factory; a reconciliation sweep stays tech-debt.

### D8. Web search stays a Next API route, structured as a service

- `ops-runner` is admin-only by contract (API-key, no browser calls), so a user-facing, latency-sensitive search cannot live there. Precedent: topic classification already does user-facing LLM work in Next routes.
- The 388-line PR #1599 route is decomposed per the services SOP into `services/webPeopleSearch/` (`index.ts`, `types.ts`, `provider.ts`, `enrich.ts`, `cache.ts` — deps injected); the route becomes a thin envelope-compliant wrapper; the browser consumes a TanStack hook (`hooks/queries/useWebPeopleSearch.ts`, keys in `lib/queryKeys.ts`). PR #1599 is then **superseded and closed unmerged** (its UA fix and UI section are carried over).

## 5. Architecture

```mermaid
sequenceDiagram
    actor Fan
    participant EM as Engage modal (vote step)
    participant WS as GET /api/v2/search/web-people
    participant SVC as services/webPeopleSearch
    participant DB as Supabase (profiles, web_people_searches, storage)
    participant ES as Elasticsearch speakers_active
    participant CR as POST /api/v2/profiles/from-web-search

    Fan->>EM: types name, local results thin
    EM->>WS: click "Search the web" (q)
    WS->>SVC: search(q)
    SVC->>DB: cache read (normalized q)
    alt cache miss
        SVC->>SVC: Claude Haiku + web_search → coerce/dedupe → wiki enrich
        SVC->>DB: cache write {search_id, people[] + person_key}
    end
    WS-->>EM: people[] (name, headline, image, socials, person_key)
    Fan->>EM: selects a web person
    EM->>CR: {search_id, person_key}
    CR->>DB: re-read cached person (server-trusted)
    CR->>DB: dedupe (x_handle → wikidata_id) else INSERT reserved profile<br/>(social_links, web_search_metadata, bio)
    CR->>DB: fetch best image → upload speaker-profile-images/web/{slug}.{ext}
    CR->>ES: indexSpeaker (slug, x_handle nullable)
    CR-->>EM: {id, slug, x_handle?, image_url}
    EM->>EM: speaker context set → podcast pick → auto-vote (slug URL)
    Note over EM,DB: existing signature flow, FK-keyed (unchanged)
    Fan->>Fan: guest page /podcasts/{slug}/guests/{profile-slug} renders (PR 1)
```

**Component inventory** (new / changed):

| Unit | Kind | Purpose |
|------|------|---------|
| `services/webPeopleSearch/` | new service | provider call (Haiku default, `?provider=openai` A/B), JSON coercion + person dedupe, Wikipedia enrichment (thumbnail + originalimage), Supabase cache, `person_key` computation |
| `web_people_searches` table | new (service-role only) | durable cache + provenance + the create endpoint's trust source |
| `GET /api/v2/search/web-people` | route (from PR #1599, rewritten thin) | envelope-compliant search |
| `POST /api/v2/profiles/from-web-search` | new route | cache-referenced creation: dedupe, image persistence, ES index |
| `services/nomineeProfileService.ts` | extend | `createProfileFromWebPerson(person)` — insert + enrichment orchestration |
| `hooks/queries/useWebPeopleSearch.ts`, `useCreateNomineeFromWeb.ts` | new hooks | TanStack, keys in `lib/queryKeys.ts` |
| `TestVotePicker` web-results section, `WebPersonCard` | new UI | engage vote step discovery + select-to-create |
| `SearchOverlay` "From the web" | from PR #1599 | + Nominate CTA → create → `engage.open` prefilled |
| Guest page + RPCs profile-keyed | changed | F1/F2/F5 fixes |
| `getHdProfileImage(profile)` util | new | storage URL as-is; twimg strip `_normal`; wikimedia original-size |

## 6. Schema changes (all additive)

1. **`web_people_searches`** — `id UUID PK`, `query_normalized TEXT UNIQUE`, `provider TEXT`, `results JSONB` (people array incl. `person_key`), `created_at`, `expires_at`, `hit_count INT`, `last_hit_at`. `REVOKE ALL FROM public, anon, authenticated; GRANT ALL TO service_role` (house pattern for backend tables).
2. **`profiles.web_search_metadata JSONB`** (nullable) — provenance for web-created rows: `{query, person_key, provider, model, searched_at, source_profiles[]}`. Mirrors the `wikidata_metadata` pattern; consolidating the provenance columns is logged as tech debt, not done here.
3. **RPC updates** — `get_podcast_nomination_votes` + `p_nominee_profile_id`, `get_topics_with_stats` + `p_speaker_profile_id`, `get_user_list` output + `slug` (all drop-and-recreate, defaults keep old callers byte-compatible; pgTAP + the v1 characterization suite must stay green).
4. No changes to `nomination_signatures` — the consolidation already did that work.

Every migration passes `MIGRATION_BASE=dLogos npm run migrations:check-order`; deploys ride develop → staging, main → prod (no manual SQL).

## 7. Rollout — one feature set per PR (all branch off `origin/develop`, PR to `develop`)

**PR 1 — X-less guest pages render (foundation, pure debt payoff)**
Migration (RPC params, §6.3 minus `get_user_list`); guest page profile-keyed per D6; signature count by FK; `generatePodGuestUrl` → slug-first (null-safe for share/comment sub-pages); `sitemap-guests.xml` emits slug URLs for X-less; remove `RecommendedNominationsStep`'s `!!x_handle` filter; conditional X-UI. QA on staging with a hand-created X-less reserved profile end-to-end (nominate → vote → comment → page). *Independently shippable; nothing downstream works without it.*

**PR 2 — Engage identity fidelity + ES slug**
`SpeakerCard` passes `{id, slug, x_handle?, …}` (fields already exist on `UserIdentity`); ES doc/transform/mapping + `slug`, `indexSpeaker` tolerates null handle; `get_user_list` returns `slug` (migration); `signedTarget` keyed slug-first; post-deploy `node scripts/search-sync/run.mjs full speakers` on staging + prod.

**PR 3 — Web people search + create bridge (one PR, supersedes #1599 — per Q5/Q6)**
The search service and the nomination bridge ship together so the feature is never half-live:
- *Search:* port PR #1599 per D8 — `services/webPeopleSearch/` + `web_people_searches` cache migration + thin envelope-compliant route; image-proxy UA fix; TanStack hook; auto-trigger with the D1 guardrails in the engage vote step + SearchOverlay "From the web" section; `WEB_PEOPLE_SEARCH_ENABLED` env gate.
- *Bridge:* `POST /api/v2/profiles/from-web-search` per D2/D3/D4/D5 — cache re-read, deterministic dedupe + `existing_candidates` name check (with `force` confirm), insert (`profile_type='reserved'`, `node_type='kol'`, `bio` = headline, `social_links` mapped `{name: Platform, url}` per the Wikidata convention, `web_search_metadata`), image fetch→storage, ES index, return profile; `profiles.web_search_metadata` migration; engage + overlay wiring (select → create/pick-existing → speaker context → normal flow); rate limits (per-IP + daily global cap); PostHog events (`web_people_search:performed`, `:nominee_created`, `source: 'web_search'` prop on the vote).
- Close #1599 as superseded (UA fix + UI carried over).

**PR 4 — Speaker page polish, consolidation & durability**
`getHdProfileImage` used by guest hero + OG; `social_links` pills on guest hero + `/profiles/[username]` (icon derived from URL, per Wikidata design); relax the profile page's `x_handle && isKOL` media gate to profile-keyed; admin photo endpoint accepts slug (storage path slug-keyed); **admin consolidation** per D4.3 (`merge-into` endpoint + admin action); ES `deleteSpeaker` + hooks at claim/merge/delete sites (D7); verify `/profiles/<slug>` resolution for X-less rows.

Each PR updates `docs/features/nominations-discovery/architecture.md` (created in PR 1, registered in `docs/README.md`) and appends to `docs/tech-debt.md` as debt is taken. No new seedable sections → no Seeding Tracker changes.

## 8. Testing

- **pgTAP:** RPC param additions (id-wins-over-handle, defaults preserve old behavior); existing characterization suite green (proves zero change for X-having nominees).
- **Jest unit:** `webPeopleSearch` (coercion, person_key stability, dedupe, cache TTL, enrichment fallbacks), `createProfileFromWebPerson` (dedupe branches, image-failure → NULL, storage path), mocked-supabase per repo pattern.
- **Jest API contract:** `web-people` + `from-web-search` routes (envelope, 410 on expired cache, rate-limit) alongside the existing signatures contract tests.
- **Storybook:** `WebPersonCard` (image/initials, platforms, loading-on-create states).
- **Staging QA script:** the consolidation's X-less live probe, extended — web-search a person with no X account → nominate → comment → share → guest page + sitemap + ES presence.

## 9. Cost & abuse controls

- Haiku + web_search ≈ 1–2¢/query (est.: ~3k in / ~600 out tokens + $10/1k searches tool fee); 7-day shared cache absorbs repeats.
- **Request dedupe (per Q4), client → server:** settled-local + <3 results + ≥4 chars + 1.2s idle before auto-fire; `AbortController` on superseded queries; TanStack session cache; server normalized-query cache; per-instance in-flight coalescing so concurrent identical queries share one LLM call. Cross-instance duplicate LLM calls are rare and accepted (the cache row settles them).
- Per-IP 15/min (kept) + **daily global cap** enforced against `web_people_searches` inserts (env `WEB_PEOPLE_SEARCH_DAILY_CAP`, default 2,000/day ⇒ ≤ ~$40/day worst case); friendly "try again tomorrow" `message` past cap.
- Creation only via cache reference (D3); per-IP create limit; `web_search_metadata` makes every web-created row auditable and bulk-revertible (the Wikidata rollback pattern).

## 10. Risks

| Risk | Mitigation |
|------|------------|
| LLM misidentifies a person / wrong image on a public page | verified-source image order (D5), provenance kept, admin photo replace + merge tooling (D4.3); live-immediately stance per Q3 |
| Duplicate profiles from name-only matches | D4 ordering + admin merge; entity-resolution logged as debt |
| RPC drop-and-recreate window | same low-traffic-deploy note as `100004`; additive defaults keep callers working |
| ES mapping change / stale docs | additive field + full re-sync runbook (done twice before); delete-sync closes the orphan source |
| Latency (7–10s) mid-flow | auto-fire only after local search settles thin (D1), skeleton + progress copy under local results, results cached for the session |

## 11. Non-goals / deferred

- **Claim flow for X-less profiles** (claim requires x_handle match today) — deferred; tech-debt entry.
- **Moderation/holdback queue** — resolved by Q3: web-created profiles go live immediately (Apify auto-create precedent), with the D4 consolidation layers (candidate check + admin merge) as the safety valve.
- **Fuzzy/ML entity resolution**, ES reconciliation sweep, provenance-column consolidation, durable scrape queue in ops-runner — tech-debt entries.
- Migrating remaining handle-based link builders beyond the F5 set (the 308 covers them).

## 12. Decisions (Ankit, 2026-07-01)

| Q | Decision |
|---|----------|
| Q1 — trigger | **Auto-run** after local results settle, with the D1 dedupe guardrails (no button) |
| Q2 — images | **Persist to Storage** at create (`speaker-profile-images`, D5) |
| Q3 — moderation | **Live immediately**, but with consolidation: create-time candidate check + admin merge tooling (D4) |
| Q4 — spend | Daily global cap kept (`WEB_PEOPLE_SEARCH_DAILY_CAP`, default 2,000/day) **plus request dedupe** (§9) |
| Q5/Q6 — shipping | **Search + create bridge together** in one PR (PR 3) superseding #1599; all PRs target `develop` |
