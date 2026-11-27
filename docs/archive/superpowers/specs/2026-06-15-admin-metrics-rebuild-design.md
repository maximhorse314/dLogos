# Admin Metrics Dashboard Rebuild — Design Spec

**Date:** 2026-06-15
**Branch base:** `develop`
**Status:** Approved design, pending implementation plan

## 1. Problem

The admin **Metrics** tab (`pages/admin/index.tsx` → `MetricsSection`) shows numbers that are wrong by ~80× and two cards stuck at 0%. The tab is the team's only at-a-glance view of platform health, and it is effectively non-functional.

## 2. Root cause (validated against live PostHog, project 136456, 30-day window)

The Metrics API (`pages/api/v2/metrics/index.ts`) runs HogQL against PostHog using a **stale event vocabulary** and a **brittle host filter**.

| Symptom | Cause | Evidence |
|---|---|---|
| Total votes shows ~10 | Counts only `podcast_v1:nomination_vote_toggle` (10 events). Real vote event is `engage_quick_vote:created` (**803 events / 753 people**). | top-events query |
| Active shapers far too low | `ACTIVE_SHAPING_EVENTS` is all `podcast_v1:*` / `x_bot_v1:*` / `admin_v1:*`; the live shaping path is `engage_quick_vote:*` / `campaign_v1:*`. | top-events query |
| "Voters also shared" = 0% | `SHARE_EVENTS` counts only `podcast_v1:guest_share_*`, which no longer fire. Sharing is barely instrumented in PostHog (`share`=3). | top-events query |
| "Active shapers retained" = 0% | Card computes `activeShapers / uniqueActiveUsers` — a visitor→shaper ratio mislabeled as retention; collapses to ~0 when the numerator is broken. | code review |
| Server-side actions dropped | Every query filters `properties.$host = 'dlogos.xyz'`, but `captureServerEvent` never sets `$host` (those events land under `null` host). | `utils/analytics.ts`, host query |

Host distribution (30d): `dlogos.xyz` 80,913 · `lite.dlogos.xyz` 40,478 · `testnet.dlogos.xyz` 2,555 · `null` 691 · `localhost:3000` 187.

## 3. Goals / Non-goals

**Goals**
1. Core cards report correct, honest numbers from the current event vocabulary, scoped to `dlogos.xyz`.
2. A **Nominations Taking Off** panel surfacing momentum from the canonical vote source (`nomination_signatures`): top velocity, fast risers, all-time leaders.
3. A **Conversion Funnel** that makes visitor→vote→signup→share conversion explicit (this is where all ratios live, including "voters also shared").
4. An **Acquisition & Traffic** panel surfacing the Instagram/Facebook-dominated traffic story.
5. **Reliable share tracking (core).** Every share action — across the engage, campaign, and legacy flows — fires one canonical PostHog event *and* persists to the DB, **including anonymous sharers**, keyed by campaign (`podcast_id` + `x_handle` + `platform`). This makes "all the people who shared the Richard Heart campaign" answerable and the funnel's share step trustworthy. (See §10.)
6. Extract the metrics UI out of the 1,103-line `pages/admin/index.tsx` into focused components.

**Non-goals**
- Including `lite.dlogos.xyz` (explicitly excluded — separate taxonomy/surface).
- Replacing PostHog with a warehouse, or building per-user drill-downs.
- Real-time/streaming metrics.

## 4. Architecture

Two data domains, each its own endpoint, each section loads independently so one slow/failing query never blanks the tab.

```
components/admin/metrics/
  MetricsSection.tsx          # tab shell + duration selector, composes the 4 sections
  CoreCards.tsx               # Section 1  (PostHog)
  NominationsTakingOff.tsx    # Section 2  (DB RPC) — tabs: velocity | risers | leaders
  ConversionFunnel.tsx        # Section 3  (PostHog)
  AcquisitionPanel.tsx        # Section 4  (PostHog)
  MetricChartDialog.tsx       # existing drill-down chart, moved here
  useMetrics.ts               # SWR hooks for both endpoints
  metricEvents.ts             # corrected event-name constants (single source of truth)

pages/api/v2/metrics/index.ts        # PostHog: core + funnel + acquisition (extended)
pages/api/v2/metrics/nominations.ts  # NEW — DB momentum, calls get_nominations_momentum RPC
supabase/migrations/<ts>_nominations_momentum_rpc.sql      # NEW RPC

# Share tracking overhaul (§10)
utils/recordShare.ts                 # NEW — canonical share helper (PostHog event + DB POST)
components/engage/ShareSocialButtons.tsx   # onShared() → onShare(platform)
components/engage/RallyStep.tsx            # wire recordShare
components/campaign/CampaignSpreadModal.tsx # route handleShare through recordShare
components/podcast/ShareNomination.tsx      # replace bespoke POST with recordShare
pages/api/v2/nomination-shares/index.ts     # accept anonymous sharers (service-role insert)
pages/api/v2/nomination-shares/sharers.ts   # NEW — get_campaign_sharers drill-down
supabase/migrations/<ts>_nomination_shares_anonymous.sql   # NEW — nullable sharer + anon identity + sharers RPC
```

**Rejected alternatives:** (B) one mega-endpoint returning everything — couples DB+PostHog, one failure kills all, no independent caching. (C) embedded PostHog insights/iframes — no DB merge for momentum, styling mismatch, no control over UX.

## 5. Data sourcing & scoping rules

- **Host scope:** a single constant `METRICS_HOST_ALLOWLIST = ['dlogos.xyz']`. Queries use `properties.$host IN (<allowlist>)`. `testnet`, `localhost`, vercel-preview, and `lite.dlogos.xyz` are therefore excluded by omission.
- **Person key:** `count(DISTINCT person_id)` for "unique people" (validated as the stable person identifier).
- **Test users:** PostHog already drops `@dlogos.xyz` emails at capture time (`utils/analytics.ts`); no extra filter needed.
- **Canonical vs tracked:** PostHog counts are *tracked activity* (subject to ad-blockers + test-user exclusion). The **DB momentum panel is the source of truth for vote counts**; a one-line caveat on the Core Cards notes PostHog totals may trail the DB.

### Corrected event constants (`metricEvents.ts`, mirrored server-side)

```
VOTE_EVENTS        = engage_quick_vote:created (primary),
                     campaign_v1:speaker_upvoted, campaign_v1:podcast_upvoted,
                     quick_vote:created,
                     podcast_v1:nomination_vote_toggle (legacy),
                     x_bot_v1:vote_add, admin_v1:vote_add (server)
NOMINATE_EVENTS    = campaign_v1:speaker_nominated, campaign_v1:podcast_nominated,
                     campaign_v1:nomination_created, campaign_v1:signature_created,
                     podcast_v1:nomination_submit_success, x_bot_v1:nomination_add,
                     admin_v1:nomination_add
SHARE_EVENTS       = campaign_v1:spread_share, campaign_v1:spread_complete,
                     campaign_v1:share_modal_action, campaign_v1:final_share_complete,
                     share_v1:content_share, nomination:share_action,
                     media_v1:media_share, podcast_v1:guest_share_success,
                     podcast_v1:guest_share_copy_link
SIGN_EVENTS        = campaign_v1:sign_success, campaign_v1:signature_created,
                     petition_v1:petition_sign
SIGNUP_EVENT       = auth_v1:signup_success
VISIT_EVENT        = $pageview
SHAPING_EVENTS     = VOTE_EVENTS ∪ NOMINATE_EVENTS ∪ SHARE_EVENTS ∪ SIGN_EVENTS
                     ∪ comment/favorite events
                     (podcast_v1:vote_comment_submit, podcast_v1:favorite_toggle,
                      speakers_v1:favorite_toggle)
```

This list lives in **one** file imported by both the API and the client; no more hardcoded drift.

## 6. Section 1 — Corrected Core Cards (PostHog)

Four honest **count** cards (no ambiguous ratios — those move to the funnel per decision (b)):

| Card | Definition |
|---|---|
| **Active shapers** | `DISTINCT person_id` over `SHAPING_EVENTS` |
| **Total votes** | `count(*)` over `VOTE_EVENTS` |
| **Unique voters** | `DISTINCT person_id` over `VOTE_EVENTS` |
| **New sign-ups** | `count(*)` over `auth_v1:signup_success` |

Each card keeps the existing click-to-open `MetricChartDialog` time-series behavior. A small caption under the row: *"Tracked activity on dlogos.xyz — vote totals are canonical in the Nominations panel below."* The mislabeled "retention" card is removed; "voters also shared" moves to the funnel.

## 7. Section 2 — Nominations Taking Off (DB RPC — headline feature)

New RPC `get_nominations_momentum(p_mode text, p_window_days int default 7, p_limit int default 10)` over `nomination_signatures`, grouped by `(podcast_id, x_handle)`:

- **votes_total** = `count(*)`
- **votes_window** = count where `created_at >= now() - p_window_days`
- **votes_prev_window** = count in the prior equal window
- **pct_change** = `(votes_window - votes_prev_window) / nullif(votes_prev_window,0)`
- **first_vote_at** = `min(created_at)`; **days_active** = days since first vote
- **shared_count** = count where `shared = true` (enables a DB-sourced share rate)
- **sparkline** = `jsonb` array of daily counts for the last 14 days

Modes:
- `velocity` → order by `votes_window` desc (recent heat) — answers "top vote velocity".
- `risers` → filter `first_vote_at >= now() - 30 days`, order by `votes_window` desc (breakout from a standing start) — answers "fast new risers".
- `leaders` → order by `votes_total` desc — answers "all-time leaders".

Nominee display (name, avatar, podcast title/slug) resolved via the same join the existing `get_podcast_nomination_votes` RPC uses (profiles/reserved by normalized `x_handle`, falling back to `nomination_catalysts`). x_handle normalized with `LOWER(REPLACE(x_handle,'@',''))` per the cross-table drift convention.

**UI:** three tabs (Velocity / Risers / Leaders), lazy-loaded per active tab. Each row: gold-ring nominee avatar + name, podcast, `votes_total`, a `votes_window` delta chip with up/down arrow + `pct_change`, a 14-day sparkline, linking to the nomination page. Reuses `GoldRingAvatar` / `HexagonVoterAvatar` per the design system.

## 8. Section 3 — Conversion Funnel (PostHog)

Explicit, ordered steps with counts and step-to-step conversion %:

```
Visitors ($pageview, DISTINCT person_id)
   ↓  vote conversion %
Voters (VOTE_EVENTS, DISTINCT person_id)
   ↓  signup conversion %
Sign-ups (auth_v1:signup_success, DISTINCT person_id)
   ↓  share conversion %  ← this is "voters also shared", clearly labeled
Sharers (SHARE_EVENTS, DISTINCT person_id)
```

Implemented as a single HogQL query using `countIf(... )` per step over the window. Once §10 lands, the share step counts the **canonical `share_v1:content_share` event** (fired by every share surface) and is cross-checked against the DB `nomination_shares` count — so it is trustworthy, not a caveat. Rendered as a horizontal/stepped funnel with drop-off percentages.

## 9. Section 4 — Acquisition & Traffic (PostHog)

- **Traffic sources:** top `properties.utm_source` and top `properties.$referring_domain` by `DISTINCT person_id` (30d). Validated leaders: ig (24.9k), fb (4.7k); instagram.com (12.6k), t.co (1.7k), facebook.com (1.6k), $direct (1.6k).
- **New vs returning:** `$pageview` split on `properties.$is_identified` / first-seen vs repeat in window.
- **Daily traffic sparkline:** `$pageview` count + `DISTINCT person_id` per day over the window.
- **Top podcasts driving votes:** `VOTE_EVENTS` grouped by `properties.podcast_id`, top N (the vote event carries `podcast_id` + `x_handle`).

## 10. Share Tracking Overhaul (reliable share numbers — core)

**Problem (validated in code):** shares are effectively untracked on the dominant path. `components/engage/ShareSocialButtons.tsx` (used by the engage `RallyStep`, the primary post-vote share surface) fires no PostHog event and no DB write — its handlers only bubble a platform-less `onShared()`. `CampaignSpreadModal` fires `campaign_v1:spread_share` to PostHog but never persists. Only the legacy `components/podcast/ShareNomination.tsx` writes to `nomination_shares`, and only for authenticated users. The `nomination_shares` table itself **cannot store anonymous sharers** (`sharer_id UUID NOT NULL` + RLS requiring `auth.uid()`). Net result: per-campaign share counts (e.g. Richard Heart) are massively undercounted and PostHog share volume is near-zero.

**Fix — one reliable share path used by every surface:**

### 10.1 DB: record anonymous shares
New migration altering `nomination_shares` (drop-and-recreate the constraint, never manual):
- `sharer_id` → **nullable**.
- Add `sharer_email TEXT` (shallow-login email when present) and `anon_id TEXT` (stable client/PostHog `distinct_id`) so anonymous sharers are identifiable and de-dupable.
- Replace the unique constraint with a unique **expression index** on `(podcast_id, lower(replace(x_handle,'@','')), coalesce(sharer_id::text, lower(sharer_email), anon_id), platform)` so one person↔nomination↔platform stays deduped whether authed or anonymous.
- Keep public `SELECT`; inserts route through the **service-role backend client** (server validates input), so RLS no longer blocks anonymous writes.
- Extend `get_nomination_shares_count` and add `get_campaign_sharers(p_podcast_id, p_x_handle)` returning the distinct people who shared a campaign (name/email/anon + platforms + first_shared_at) — this is the "all the people who shared Richard Heart" query.

### 10.2 API: `/api/v2/nomination-shares` accepts anonymous
- Drop the hard auth requirement. Derive identity: authed → `sharer_id`; else `sharer_email` (from session/shallow login) and/or `anon_id` from the body. Require at least one identity component + `platform`.
- Idempotent upsert on the new expression index. Same `{success,error,data}` envelope. Keep the 60/min rate limit.

### 10.3 Client: one canonical `recordShare()` helper
A single helper (`utils/recordShare.ts` or a `useRecordShare` hook) that on every share action:
1. Fires the **canonical PostHog event `share_v1:content_share`** with consistent props: `podcast_id`, `x_handle`, `platform`, `surface` (engage|campaign|legacy|page), plus identity enrichment already done by `captureEvent`.
2. POSTs to `/api/v2/nomination-shares` with `{ podcast_id, x_handle, platform, sharer_email?, anon_id? }`.
Both fire-and-forget with error isolation (a failed DB write never blocks the share intent).

### 10.4 Wire it into every surface
- **`ShareSocialButtons`**: change `onShared?()` → `onShare?(platform)`; each handler (X, Facebook, WhatsApp, Instagram, native, copy) reports its platform. `RallyStep` passes `onShare={(p) => recordShare({...})}` (replacing the bare `setHasShared(true)`, which it still does for UI).
- **`CampaignSpreadModal`**: route its existing `handleShare(platform)` through `recordShare` (keeps `campaign_v1:spread_share` for back-compat or drops it in favor of the canonical event — TBD-free decision: **keep both**, dashboard reads the canonical one).
- **Legacy `ShareNomination`**: replace its bespoke POST with `recordShare` so authed + anonymous both persist.
- Platform value normalized to the `nomination_shares` CHECK set (`x|facebook|whatsapp|telegram|text|native|copy_link`); `instagram` added to the CHECK via the migration.

### 10.5 Dashboard surface
The Nominations panel (§7) gains a **share column** (DB `nomination_shares` count per campaign) and each row links to a "who shared" drill-down backed by `get_campaign_sharers`. The funnel share step (§8) reads the canonical PostHog event and reconciles against this DB count.

## 11. Cross-cutting fixes

1. **Decouple query host from ingestion host.** Add `POSTHOG_API_HOST` (default `https://us.posthog.com`) used only for the query-API base URL, so `NEXT_PUBLIC_POSTHOG_HOST` (client ingestion, `us.i.posthog.com`) and the server query host stop colliding. Already added to `.env.local`.
2. **Server-side `$host`.** Set `$host: 'dlogos.xyz'` in `captureServerEvent` so `x_bot`/`admin` actions are attributable and not stranded under `null` host. (Low volume today; keeps the allowlist correct going forward.)
3. **Host allowlist constant** replaces the inline `= 'dlogos.xyz'` equality.

## 12. API contracts

**PostHog (extended) — `GET /api/v2/metrics`**
- `?metrics=core,funnel,acquisition&duration=7` — one request returns all three (existing `Promise.all` fan-out). `ALLOWED_METRICS` gains `funnel` and `acquisition`; each gets a query builder + parser following the existing `voterSharing` object pattern.
- Response keeps the `{ success, error, data }` envelope. `data.core` = the four card values; `data.funnel` = `{ steps: [{key,label,count,conversionFromPrev}] }`; `data.acquisition` = `{ sources, referrers, newVsReturning, dailyTraffic, topPodcasts }`.
- Rate limit raised from 10→20 req/min (tab now issues 2 requests: PostHog + nominations).

**DB momentum — `GET /api/v2/metrics/nominations?mode=velocity&days=7&limit=10`** (`withPublicReadApi`, read-only)
- Returns `{ success, error, data: { mode, days, items: [...] } }`.
- Item: `{ podcastId, podcastTitle, podcastSlug, xHandle, nomineeName, nomineeImageUrl, votesTotal, votesWindow, votesPrevWindow, pctChange, firstVoteAt, sharedCount, sparkline: number[], nominationUrl }`.

**Share recording — `POST /api/v2/nomination-shares`** (modified, §10.2)
- Body: `{ podcast_id, x_handle, platform, sharer_email?, anon_id? }`; anonymous allowed (≥1 identity component required).

**Campaign sharers — `GET /api/v2/nomination-shares/sharers?podcast_id=&x_handle=`** (new) → distinct people who shared a campaign (via `get_campaign_sharers`), for the "who shared" drill-down.

## 13. Component structure & state

- `MetricsSection` owns the `duration` (1/7/30) selector and renders the four section components, passing `duration`.
- Data fetching via SWR hooks in `useMetrics.ts` with the four mandated options (`revalidateOnFocus/Reconnect/IfStale`, `keepPreviousData`). Core/funnel/acquisition share one SWR key (one request); nominations uses a key per `(mode, days)`.
- Each section renders its own skeleton + error state locally (independent failure).

## 14. Error handling

- API: existing try/catch + `errorResponse`; PostHog timeout (30s) and key-missing errors already handled. New RPC endpoint wraps Supabase errors in `errorResponse`.
- UI: per-section error card with a retry button; a failed section does not block others.
- Missing PostHog creds (e.g. local without keys) → core/funnel/acquisition show a clear "PostHog not configured" state; the Nominations panel (DB) still works.

## 15. Testing

- **RPC:** SQL unit checks against staging — velocity ordering, prev-window math, riser date filter, leaders ordering, x_handle normalization, sparkline length = 14.
- **API:** Jest for `nominations.ts` (mode validation, envelope shape) and for the new PostHog query builders/parsers (funnel `countIf`, acquisition assembly) with mocked PostHog responses.
- **Share tracking (§10):** Jest for `recordShare` (fires canonical event + POSTs once per platform), for the modified `nomination-shares` POST (anonymous insert + idempotent upsert on the expression index), and `get_campaign_sharers` SQL (dedup across authed/anon identities). A regression test asserting `ShareSocialButtons` reports the platform on each handler.
- **Event constants:** a test asserting `metricEvents.ts` is imported by the API (no divergent hardcoded lists remain).
- **Manual:** verify against live PostHog that corrected Total Votes ≈ 800/30d (vs current 10), that funnel visitor count ≈ `$pageview` distinct persons on dlogos.xyz, and that a real share through the engage flow lands a `nomination_shares` row (authed + logged-out) plus a `share_v1:content_share` event.

## 16. Rollout

- New migration committed under `supabase/migrations/` (applied via CI/CD `supabase db push` on merge — never manually).
- `POSTHOG_API_HOST` added to Vercel env (prod already has the query key/project ID — partial numbers prove it).
- `nomination_shares` schema change is an additive `ALTER` (nullable column + new index); the constraint swap is drop-and-recreate inside one migration. No backfill — historical anonymous shares were never captured and can't be recovered.
- Old `MetricChartDialog` reused.

## 17. Known gaps / future

- **Backfill:** anonymous shares before §10 ships are unrecoverable; share history starts accumulating reliably from deploy.
- **`campaign_v1:*` events:** included for forward-compat though near-zero today; if the campaign flow scales, no dashboard change needed.
- **lite.dlogos.xyz:** excluded now; if it gains real shaping actions, add its host + taxonomy as a separate scope toggle.
