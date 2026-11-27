# Nominations Discovery — General-Purpose Nominations (PR 1–2)

How the guest ("nomination") page renders **X-less nominees** — public figures
nominated without a Twitter/X handle — and how identity flows through the page
without breaking the existing handle-based surfaces.

Full roadmap (PRs 2–4): `docs/archive/superpowers/specs/2026-07-01-general-purpose-nominations-design.md`.
PR 1 section below covers what PR 1 shipped; see **PR 2** at the end for the
engage/discovery follow-through.

## Design pillars

1. **The profile is the identity; the handle is an optional attribute.** Since the
   profiles-consolidation migration, every nominee is a row in `profiles` with a
   durable `slug`; `x_handle` can be `NULL`. Reads must key on the profile, not
   the handle, or X-less nominees are structurally invisible.
2. **Resolve identity once, thread it everywhere.** The `[xHandle]` URL segment is
   resolved to a single `ResolvedNominee` at the top of `getServerSideProps` and
   passed through every fetch, TanStack cache key, and URL builder below it —
   never re-derived from the URL segment mid-page.
3. **Additive, not breaking.** Every touched RPC gained a new `DEFAULT NULL`
   profile-id param appended last; existing positional callers (legacy API
   routes, other pages) are untouched. No RPC signature was removed.
4. **Slug-first URLs, handle URLs redirect.** `/guests/<slug>` is canonical and
   renders in place; `/guests/<handle>` 308-redirects to the slug URL (query
   params preserved) so old links and the sitemap stay valid.

## Key considerations

- **Two-branch resolution, not a new code path.** The page's gate resolves the URL
  segment by slug or by handle to one nominee profile (`services/nominations` `resolvePair`),
  never to a bare handle string (the retired Pages page did this from `segmentIsHandle`).
- **Legacy "handle with no profile row" still renders.** A handle with no
  matching `profiles` row is a real, if rare, data gap — the page keeps
  rendering on the bare handle (`resolvedNominee = {id: null, slug: null,
  x_handle: handle}`) rather than 404ing.
- **Not every read got a profile-id param.** Only the five RPCs/tables PR 1
  needed were extended (Core components below); other callers degrade to a
  truthy-handle guard with a row-count/FK fallback — tracked in tech-debt.
- **Identifier discipline: cache keys are slug-first, everything else is
  handle-first — unless the endpoint explicitly resolves a profile id.**
  TanStack cache keys use `nomineeKey()` (slug-first) so the SSR seed and the
  client `useQuery` compute the identical key. API URLs, localStorage keys, and
  analytics identifiers default to `canonicalHandle || nomineeCacheKey`
  (handle-first) because most `nominations/[xHandle]` REST endpoints do **not**
  resolve a slug. **PR 2 refines this:** `batch-vote-status` now accepts
  `nominee_profile_id` per item, so surfaces that already hold a resolved
  profile id (engage's `speakerIdentifier`, `hottest`) MAY send it instead of a
  handle — the rule is "send the identifier the endpoint resolves," not
  "always handle." Flip a surface to slug/id-first only after verifying its
  endpoint resolves the segment via `resolveNomineeIdentifier` (or, for
  `batch-vote-status`, sends `nominee_profile_id` directly).

## Core components

| Concern | File | Role |
|---|---|---|
| Identity seam | `utils/nomineeIdentity.ts` | `ResolvedNominee {id, slug, x_handle}`; `nomineeKey()` (slug-first cache key; API/localStorage/analytics identifiers are handle-first — see Key considerations); `nomineeRpcFilter()` (id-first RPC param, handle fallback) |
| Guest page | `legacy/pages-router/pages/podcasts/[slug]/guests/[xHandle]/index.tsx` | Resolves `ResolvedNominee` once; threads it through ~26 TanStack keys, every SSR read, and props; X-less 404 removed; share-image/OG chain gated on truthy handle with avatar/logo fallback |
| Activity feed | `services/discovery/activity.ts` `listActivity` | one core keyed by `podcastId` / `nomineeProfileId` / `actorProfileId` (the sweep's P3; replaced `assembleActivity`) |
| Read RPCs | migration `20260701120000` | Additive `p_nominee_profile_id`/`p_speaker_profile_id` on `get_podcast_votes`, `get_podcast_nomination_votes` (also: nominee join via FK, grouped by `(nominee_profile_id, x_handle)` so two X-less nominees don't collapse into one NULL group), `get_topics_with_stats`, `get_nomination_shares_count`, `get_nomination_page_views` |
| Contract test | `supabase/tests/database/identity/nomination_read_rpcs_profile_keyed.test.sql` | pgTAP: profile-id filtering, FK-joined JSONB, no NULL-group collapse, no vote fan-out |
| URL builder | `utils/utils.ts` → `generateGuestPath()` | Slug-first path builder; falls back to the legacy `generatePodGuestUrl()` (handle-based) when no slug |
| Discovery surface | `app/api/sitemap-guests.xml/route.ts` over `services/discovery` `listSitemapGuests` | Includes X-less nominees via `nominee.slug` |
| Sub-pages | `share.tsx`, `comment.tsx` | Profile-keyed vote counts (guarded on truthy handle, FK-count fallback); links built via `generateGuestPath` |

## Trade-offs

- **Per-read migration, not a schema rename.** Extending five RPCs additively
  (rather than replacing `x_handle` with `nominee_profile_id` everywhere) means
  zero blast radius for existing callers, at the cost of a `resolvedNominee.id
  ? ... : ...` branch at every touched guest-page call site — verbose, but each
  branch is a straight, auditable diff from what was there before.
- **Coverage is intentionally partial.** Only the RPCs/tables the guest page
  itself reads were extended; callers one hop out (share/comment vote counts,
  signer stats) stayed on the truthy-handle guard, keeping the migration's DB
  surface reviewable. The gap is enumerated below, not silent.
- **`nomineeKey()` can throw.** A `ResolvedNominee` with neither `slug` nor
  `x_handle` is a data-integrity bug, not a state to render through — it
  throws rather than silently keying the cache on `undefined`.

## Strengths & weaknesses

- **Strength:** one seam (`ResolvedNominee` + its two helpers) instead of a
  parallel "handle or id" branch reinvented at each of the ~26 call sites — the
  branch logic lives once, in `nomineeRpcFilter`/`nomineeKey`.
- **Strength:** the pgTAP contract test pins the exact failure mode this PR
  fixes (NULL-group collapse across distinct X-less nominees) at the DB layer,
  independent of the page.
- **Weakness:** the `resolvedNominee.id ? ... : ...` branch is duplicated ad hoc
  at each guest-page call site rather than factored into one query-builder
  helper — acceptable for this PR's diff size, revisit if PR 2+ adds more.
- **Weakness:** `get_nomination_signer_stats` and
  `get_podcast_nomination_votes_count` weren't extended, so those two reads
  silently no-op/guard for X-less nominees instead of truly resolving them
  (tech-debt).

## Feedback & improvements

- The RPC migration was written test-first (pgTAP red commit `4e8bcb8f` before
  the green migration `caf7d618`) specifically to pin the NULL-group-collapse
  bug — the kind of regression that's invisible in a manual click-through
  (looks fine with one X-less nominee, silently merges votes with a second).
- **Next:** PR 2 (engage identity fidelity + ES slug) unfilters
  `RecommendedNominationsStep`; PR 3 adds web search + the create bridge; PR 4
  extends `get_nomination_signer_stats` / `get_podcast_nomination_votes_count`
  and generalizes custom share templates off `x_handle`. Full list in
  [tech-debt.md](../../tech-debt.md).

```mermaid
sequenceDiagram
  participant U as Browser
  participant SSR as getServerSideProps
  participant NI as nomineeIdentity.ts
  participant DB as profiles / RPCs
  participant Q as TanStack cache

  U->>SSR: GET /podcasts/:slug/guests/:xHandle
  alt segment is a handle
    SSR->>DB: profiles.select(slug).eq(x_handle, segment)
    DB-->>SSR: slug found
    SSR-->>U: 308 redirect → /guests/:slug (+ query passthrough)
  else segment is a slug
    SSR->>DB: profiles.select(id, slug, x_handle).eq(slug, segment)
    DB-->>SSR: {id, slug, x_handle | null}
    SSR->>NI: build ResolvedNominee
    NI-->>SSR: nomineeKey() + nomineeRpcFilter()
    SSR->>DB: get_podcast_nomination_votes / get_topics_with_stats /<br/>get_nomination_shares_count / get_nomination_page_views<br/>(...nomineeRpcFilter(resolvedNominee))
    DB-->>SSR: profile-keyed rows (X-less resolves)
    SSR->>Q: setQueryData(guestPageKeys.*(slug, nomineeKey), data)
    SSR-->>U: props {resolvedNominee, dehydratedState}
    U->>Q: useQuery(guestPageKeys.*(slug, nomineeKey(resolvedNominee)))
    Q-->>U: cache hit — no re-fetch, renders immediately
  end
```

## PR 2 — engage identity fidelity + discovery-surface parity

PR 2 threads `{id, slug}` through the **engage** picker/vote flow and the
**discovery** surfaces (`hottest`, batch-vote-status), so X-less nominees can
be voted for and shown "already voted" state without a handle.

- **`get_user_list` source switch** (migration `20260701150000`): reads
  `nomination_signatures` grouped by `nominee_profile_id` instead of the
  frozen `podcast_nomination_votes` (stale since the 2026-01 signature
  cutover — same latent bug `get_kol_activity_feed` had, fixed in
  `20260610100007`). **Behavior change:** vote counts on this RPC's callers
  now move live instead of reflecting frozen historical data — expected, not
  a regression; follows the same consolidation precedent as the profiles/
  votes migration. Additive `+id`/`+slug` output columns; `x_handle` nullable.
- **Per-item identifier support:** `nominations/hottest` aggregates by
  `nominee_profile_id` (X-less included, `nominee.slug` in the payload) and
  `/api/v2/batch-vote-status` accepts either `x_handle` or
  `nominee_profile_id` per nomination item (handle wins if both are sent),
  keying its response the same way. `RecommendedNominationsStep` no longer
  filters `!!n.x_handle` — its local `voteStatusKey()` helper is the one place
  that builds/reads that composite key so the payload-builder and the
  response-lookup can't disagree (not yet exported/shared — see tech-debt).
- **`NominationMasonryGrid` slug-URL canonicalization:** guest links now
  render `/guests/<slug>` first, falling back to the handle URL — an
  intentional canonicalization ahead of the other explore surfaces
  (`TrendingGuestsScroller`, `HeroVisualGrid`, admin-pin exclude), which
  remain handle-URL/handle-keyed by design for now (tech-debt).

## PR 3 — web search + create bridge

When a fan searches a person who isn't on dLogos yet, PR 3 finds them on the
web (LLM + web_search), lets the fan pick one, mints a `profiles` row from the
cached result, and drops them straight into the existing vote flow — no handle
required. Behind a `NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED` flag (off by default).

### Design pillars

0. **Grounding and the output spec cannot share one call.** Measured 2026-08-18:
   a Gemini request carrying the full people-shape specification issues **zero**
   `google_search` queries, while the same key and model with a short prompt
   searches immediately — and the spec suppresses the tool wherever it sits, so
   moving it to the user turn does not help. For its first year this feature
   therefore answered from training data alone, silently wrong for anyone who
   became notable after the model cutoff. The gemini path is now **two calls**:
   a short grounded research call, then an ungrounded formatting call over its
   notes. `web_search_calls.search_queries` is what proves it is still searching
   — if that column goes to 0, the feature has silently regressed to guessing.

1. **The cache row is the trust source, never the client (D3).** Search results
   are written to `web_people_searches`; the create endpoint takes only a
   `{search_id, person_key}` **reference** and re-reads the cached person
   server-side. The browser can't inject arbitrary name/image/socials into a
   `profiles` row. Expired cache → `410` and the client re-runs the search.
2. **Profile-row-first.** Selection *is* creation — the row exists before the
   vote, so the whole downstream path (signature, guest page, ES) is the normal
   FK-keyed flow from PR 1/2, unchanged. Web-created rows are `profile_type
   ='reserved'` with `x_handle` nullable.
3. **Deterministic dedupe, auditable provenance.** Create dedupes in a fixed
   order (existing `x_handle` → wikidata QID → exact-normalized name candidates,
   which surface an "Already on dLogos" panel needing `force` to override). Every
   web-created row carries `web_search_metadata` (query, person_key, provider,
   model, source profiles) so the whole cohort is auditable and bulk-revertible.
4. **The LLM call is rate-limited and capped, never on the request's critical
   path twice.** A shared 7-day cache, per-instance in-flight coalescing, a
   per-IP limit, and a global daily cap (§ Cost controls) keep spend bounded; the
   fan only waits for the LLM on a true cache miss.

### Core components

| Concern | File | Role |
|---|---|---|
| Search service | `services/webPeopleSearch/` | `index.ts` barrel; `search.ts` `searchWebPeople(db, opts)` orchestrator (throws `AppError`: `web_people_search_disabled` / `_cap` / `_caller_cap` / `_not_configured` / `_failed`) (cache read → coalesce → cap check → provider → **ledger write** → enrich → cache write); `provider.ts` (gemini `gemini-3.5-flash-lite` default via **two calls**, see below, on **Google Agent Platform** (`aiplatform.googleapis.com`, key `GOOGLE_AGENT_PLATFORM_API_KEY`) with AI Studio (`GEMINI_API_KEY`) as the fallback when that key is absent; `?provider=anthropic\|openai`); `parse.ts` (zod-coerce, dedupe, cap 5); `enrich.ts` (Wikipedia thumbnail for display, originalimage for HD create); `cache.ts` (normalize, 7-day TTL, hit accounting); `log.ts` (`logSearchCall`, `countSearchCallsToday`); `personKey.ts` (sha256/16); `mint.ts` (`mintPersonFromPick`, `mintPersonByName`, over `profiles.createPersonFromWeb`); `types.ts` |
| Cache table | migration `20260703100000_create_web_people_searches.sql` | `web_people_searches` (service-role only), keyed by `query_normalized`. Also adds `profiles.web_search_metadata` |
| Usage ledger | migration `20260818090000_create_web_search_calls.sql` | `web_search_calls` (service-role only): one row per **provider call** — `ok\|empty\|error`, `surface`, provider-reported `search_queries`/tokens, `latency_ms`. The daily meter, and the only place empty/failed calls are visible |
| Search route | `GET /api/v2/search/web-people` | env-gated (`503` off), per-IP `15/min`, `429` past the daily cap; envelope-compliant. (The image-proxy Wikimedia UA fix it carried went with the proxy, 2026-10-14.) |
| Create action | `mintWebPersonAction` (`app/_shared/search/actions.ts`) | replaced `POST /api/v2/profiles/from-web-search` (retired, sweep P3): guard (`10/min`) → `mintPersonFromPick` (cache-referenced only: `web_search_expired` on expiry, `web_search_not_found` on unknown ref) → `{created, profile}`; effects index the new person (`search.indexPerson`) and capture `nominee_created` |
| Operator route | `POST /api/v2/product/speakers/from-web` | **Token-gated one-shot** (search + create + URL) for trusted operators and scripts. `withProductApi` (Bearer `PRODUCT_API_KEY`), same env gate, `maxDuration 60`. Delegates entirely to `webPeopleSearch.mintPersonByName`; owns no dedupe or identity rules; indexing is its `after()` effect |
| Create logic | `services/profiles/people.ts` → `createPersonFromWeb` (P4) | dedupe chain; `social_links` display-name map; `web_search_metadata` provenance; image → `speaker-profile-images/web/{slug}.{ext}` (HD-aware); ES indexing is the caller's effect |
| Data hooks | `hooks/queries/useWebPeopleSearch.ts`, `useCreateNomineeFromWeb.ts` (Pages and admin only) | TanStack over the search route and `mintWebPersonAction`; `webPeopleKeys` in `lib/queryKeys.ts`; analytics chokepoints (`web_people_search_v1:*`) |
| Discovery UI | `components/engage/WebPeopleResults.tsx`, `WebPersonCard.tsx` | shared "From the web" section (skeleton, candidate "Already on dLogos" panel, force-create); mounted by the engage picker (`TestVotePicker`) and `SearchOverlay` |

### The operator route (token-gated, one call)

`POST /api/v2/product/speakers/from-web` collapses the two browser steps into
one call an operator or a script can drive: `{name}` in, the live speaker-page
URL out.

The two public routes already do the work, but not in a usable shape for this:
they are two round trips with a `{search_id, person_key}` handoff meant for a
browser session holding state between them, neither returns a URL, they are
**unauthenticated**, and they draw the 20/day anonymous per-caller allowance.
They are *not* bot-blocked, contrary to a common assumption in this repo —
`withPublicReadApi` sets `blockBots: false`, and a bare `curl` reaches both on
production (verified 2026-08-26). The `withApiSecurity` UA block applies to
routes taking its defaults, not to these.

Three properties are deliberate:

- **A URL is only ever returned for a profile that was actually resolved.** An
  exact-name collision is `status: "needs_review"` with `url: null` and every
  same-name profile listed with its own URL, because a shared name is not a
  resolved identity. `force: true` overrides, exactly as the browser panel does.
- **The top-ranked pick is stated, not assumed.** `search.selected` plus
  `search.alternatives` (each with a `person_key`) mean a wrong pick is visible
  and correctable in one follow-up call.
- **It is exempt from the per-caller daily limit, not from the global cap.**
  That limit buckets ANONYMOUS callers by an IP hash to stop one client eating
  everyone else's allowance; a shared-secret caller is not that, and the 20/day
  external tier would make the endpoint useless. It passes `callerHash: null`
  and `surface: 'product_api'`, so `WEB_PEOPLE_SEARCH_DAILY_CAP` still bounds
  spend and every call stays attributable in `web_search_calls`.

The token is `PRODUCT_API_KEY`, shared with the read-only `/api/v2/product/*`
routes. This one **writes** and spends LLM budget, so a leak costs more than it
does there; splitting it into its own key is the obvious hardening step if the
token ever goes beyond a named operator.

### Auto-fire guardrails (D1)

The web section mounts and fires **only** when all hold, so the LLM never runs on
every keystroke: flag on **and** the local speaker search has *settled* (not
loading) **and** **no local result name-matches the query** (relevance gate,
`lib/people-search/webPeopleGate.ts` — the original `< 3`-results count gate never
fired against fuzzy ES, which returns 3+ loose hits for almost any name) **and**
the settled query is `≥ 4` chars **and** the 1200ms-idle debounced web query has
caught up with the live input.
The engage picker mounts it on **both** the thin-results and the zero-results
branch; `SearchOverlay` mounts it in its no-results branch, and `onResolved` opens
`engage.open(START_CAMPAIGN, deferAuthUntilSubmit)` prefilled with the new nominee.

### Session budget (UI)

Every surface that fires the search (the nominate pair stage, the engage picker,
Cmd+K) draws on one **10-searches-per-tab-session** budget,
`lib/people-search/webSearchBudget.ts` (sessionStorage). A search is spent when a
request is actually sent, never for a cached answer, and once the budget is gone the
lane says so ("You've used this session's 10 web searches...") instead of going
quiet. It is a UI guard: a script calling the route directly never sees it, which
is what the per-IP and daily caps below are for. The pair stage uses the same 1.2s
idle rule as Cmd+K, so a name typed at an ordinary pace costs one search, and it
renders the lane **above** the near-miss dLogos tiles: the lane only runs when no
local result is the person, so leading with the local list buried the one right
answer.

### Cost controls (§9)

Layered dedupe, client → server: settled-local + no-close-local-match + `≥4` chars + 1.2s idle
before auto-fire → `AbortController` cancels superseded queries → TanStack session
cache → server normalized-query cache (7-day) → per-instance in-flight coalescing
(concurrent identical queries share one LLM call). Per-IP `15/min` plus a global
`WEB_PEOPLE_SEARCH_DAILY_CAP` (**300/day** in prod; code default 2000) counted off
`web_search_calls` rows, plus a **tiered per-caller** limit bucketed on a salted
hash of the caller IP: `WEB_PEOPLE_SEARCH_APP_DAILY_CAP` (**200/day**) for our own
web app and `WEB_PEOPLE_SEARCH_CALLER_DAILY_CAP` (**20/day**) for everything else.
The tiers exist because one app IP is often many people (office, campus and
mobile-carrier NAT all share an address), so a tight per-IP number would cut off
real users long before an agent. The tier comes from browser-set `Origin` /
`Sec-Fetch-Site` compared against the request's own `Host` — reliable for browser
traffic, forgeable by a non-browser client, so it is traffic **shaping**, not
authentication: it picks your allowance, never whether you are let in, and the
global cap still bounds a forger. Unattributed callers default to the small tier.
The global cap protects the budget; the per-caller ones stop a single client
consuming everyone else's allowance. The two return
DIFFERENT codes (`web_people_search_cap` vs `web_people_search_caller_cap`) so an
automated caller can tell "you are out" from "we are out", and the per-caller 429
carries the limit, the reset time and `Retry-After`. Past it, `429` with a friendly "try again tomorrow"
message. Cross-instance duplicate LLM calls are rare and accepted — the cache row
settles them (tech-debt).

### Analytics

`web_people_search_v1:performed` (in the hook `queryFn` — network hits only) and
`web_people_search_v1:nominee_created` (on the server, in `mintWebPersonAction`'s and the vote
action's effects, `{surface, person_key, has_x_handle}`). The vote itself carries an optional `source:
"web_search"` on `engage_quick_vote:created`. See
[analytics-events.md](../../analytics-events.md).

```mermaid
sequenceDiagram
  participant Fan
  participant UI as Engage picker / SearchOverlay
  participant WS as GET /search/web-people
  participant SVC as services/webPeopleSearch
  participant CR as mintWebPersonAction
  participant DB as profiles / web_people_searches / storage
  participant ES as Elasticsearch

  Fan->>UI: types name, no local match (idle 1.2s)
  UI->>WS: q (guardrails passed)
  WS->>SVC: searchWebPeople(q)
  SVC->>DB: cache read (normalized q)
  alt cache miss (and under daily cap)
    SVC->>SVC: LLM + web_search → coerce/dedupe → wiki enrich
    SVC->>DB: cache write {search_id, people[] + person_key}
  end
  WS-->>UI: people[] (name, headline, image, socials, person_key)
  Fan->>UI: selects a web person
  UI->>CR: {search_id, person_key}
  CR->>DB: re-read cached person (server-trusted)
  CR->>DB: dedupe (x_handle → QID → name) else INSERT reserved profile<br/>(social_links, web_search_metadata) + image → storage
  CR->>ES: after(): indexPerson (slug, x_handle nullable, best-effort)
  CR-->>UI: {created, profile {id, slug, x_handle?}}
  UI->>UI: speaker context set → podcast pick
  Note over UI,DB: existing FK-keyed signature/vote flow (PR 1/2, unchanged)
```
