# ES Search Popularity Ranking — Design

**Date:** 2026-04-23
**Branch:** `feature/es-popularity-ranking` (off `origin/develop`)
**Scope:** Podcast + speaker search endpoints (Project A of a two-project plan — click/view signal is Project B, separate spec).

## Problem

Search for "bad friends" on [dlogos.xyz](https://dlogos.xyz) returns the Santino/Lee "Bad Friends" podcast (295 episodes, Podcast Index popularity `10/10`) at **position 6** — behind obscure podcasts with 2–10 episodes and popularity `1–2`. Speaker search has the same symptom for low-follower-count records out-ranking high-follower-count ones.

Evidence (ES query on prod `prod_podcasts_active`, 2026-04-23):

| Rank | Podcast | `_score` | `pi_popularity_score` | `total_episodes_count` |
|---|---|---|---|---|
| 1 | football TAKEOVER: Football with Friends | 69.33 | 1 | 10 |
| 2 | BAD FRIENDS (caps) | 67.99 | 2 | 2 |
| 3 | The Baddie Friends | 67.99 | 1 | 31 |
| 4 | Sports With Friends | 67.99 | 4 | 503 |
| 5 | Football and Friends | 67.99 | 1 | 1 |
| **6** | **Bad Friends (Santino/Lee)** | **67.98** | **10** | **295** |

## Root cause

`services/elasticsearchService.ts:190-194` applies popularity as a **sort tiebreaker after `_score`**:

```typescript
sortOptions.push(
  { "pi_popularity_score": { order: "desc" } },
  { "total_episodes_count": { order: "desc" } }
);
```

In practice `_score` differs by 0.01 between rows (67.99 vs 67.98) so the tiebreaker never fires. The indexed `rank_feature` fields (`pi_popularity_score`, `total_episodes_count`, `x_follower_count` — already configured in the index mappings during sync) are completely unused by the query itself.

Speakers query (`services/elasticsearchService.ts:688-692`) has the identical pattern.

## Fix

Add ES `rank_feature` queries to the `bool.should` arrays so popularity contributes additively to `_score`. Drop popularity/episode-count from the sort (redundant once in `_score`). Keep sort behaviour for no-query browsing unchanged.

The signals are already in the index — query-side change only. **No DB changes, no ES reindex, no migrations, no backfill.**

## Concrete edits (one file: `services/elasticsearchService.ts`)

### Constants (new)

Add as module-scope constants at the top of `services/elasticsearchService.ts`, above the class definition:

```typescript
// Popularity-boost tuning knobs. Contribute `boost × log(1 + field)` to _score
// when present in bool.should as rank_feature queries. Lower = less popularity
// influence on ranking; raise if results still feel too relevance-dominated.
const PODCAST_POPULARITY_BOOST = 10;
const PODCAST_EPISODE_COUNT_BOOST = 5;
const SPEAKER_FOLLOWER_BOOST = 8;
```

### Podcast search (`searchPodcasts`, lines 199–417)

Append to `bool.should[]` (after the existing name/description/category clauses, around line 291):

```typescript
{
  rank_feature: {
    field: "pi_popularity_score.rank",
    boost: PODCAST_POPULARITY_BOOST,
    log: { scaling_factor: 1 }
  }
},
{
  rank_feature: {
    field: "total_episodes_count.rank",
    boost: PODCAST_EPISODE_COUNT_BOOST,
    log: { scaling_factor: 1 }
  }
}
```

### `buildSortOptions` (lines 182–197)

Remove `pi_popularity_score` and `total_episodes_count` from the sort **when a query is present** — popularity now lives in `_score`. Keep them as fallback sort for empty-query browse mode.

```typescript
private static buildSortOptions(sort: string, hasQuery: boolean) {
  if (hasQuery) {
    // Popularity contributes to _score via rank_feature queries.
    return [{ _score: { order: "desc" } }];
  }
  // No query (browse/list mode): sort by popularity and episode count.
  return [
    { "pi_popularity_score": { order: "desc" } },
    { "total_episodes_count": { order: "desc" } }
  ];
}
```

### Speaker search (`searchSpeakers`, lines ~503–766)

Append to the speaker `bool.should[]` **only in the name-query branch**, NOT in the `@handle`-query branch. Rationale: when a user types `@somehandle` they expect exact-handle dominance — adding a follower-count boost could surface a popular handle that prefix-matches over the exact match (e.g., `@lex` searcher gets a 10M-follower `@lexvoncross` above `@lexfridman`). Name-query branch is where popularity helps break near-ties.

```typescript
{
  rank_feature: {
    field: "x_follower_count.rank",
    boost: SPEAKER_FOLLOWER_BOOST,
    log: { scaling_factor: 1 }
  }
}
```

Simplify the sort (lines 688–692):

```typescript
// Was: [{ _score: ... }, { x_follower_count: ... }]
searchBody.sort = [{ _score: { order: "desc" } }];
```

### Expected outcome

With boosts `PODCAST_POPULARITY_BOOST = 10`, `PODCAST_EPISODE_COUNT_BOOST = 5`:

| Podcast | `_score` before | `+10·log(1+pi_pop)` | `+5·log(1+eps)` | `_score` after |
|---|---|---|---|---|
| football TAKEOVER (pop=1, eps=10) | 69.33 | +6.9 | +12.0 | **88.2** |
| BAD FRIENDS caps (pop=2, eps=2) | 67.99 | +11.0 | +5.5 | **84.5** |
| Bad Friends Santino/Lee (pop=10, eps=295) | 67.98 | +24.0 | +28.4 | **120.4** ← **#1** |

## Why additive `rank_feature` (not `function_score` multiplicative)

- **`rank_feature` query is what ES ships for this exact job.** The index already has `rank_feature` type mappings on `pi_popularity_score`, `total_episodes_count`, `x_follower_count` (configured in `scripts/search-sync/run.mjs:473-601`). `rank_feature` query natively consumes those.
- **Smallest code change.** Two extra `should` clauses in podcasts, one in speakers. Tuning = three integer constants.
- **Additive (not multiplicative) matches the problem.** The relevance `_score` of "bad friends" for the popular podcast is _already_ high (67.98) — we just need a fixed additive bump, not a relevance multiplier. A multiplier over a low `_score` (e.g., an irrelevant but popular doc scoring 5) wouldn't lift it high enough to surface spuriously.
- Alternatives (`function_score`, `script_score`) considered and rejected for unnecessary complexity at this stage.

## Known limitations (intentional, not a bug)

- **Wikidata-imported speakers (~20,990 rows)** have `x_follower_count = 0` in Postgres, but are indexed in ES as `x_follower_count = 1` via the `Math.max(1, ...)` sentinel in `scripts/search-sync/run.mjs:388`. The boost term is `8 × log(1 + 1) ≈ 5.5` — a uniform small lift that doesn't differentiate them from each other but pushes them below speakers with real follower counts. Behaviour acceptable for this PR; backfilling real follower counts from Twitter is a separate future task.
- **Search quality on "common name" queries** (e.g., "anna", "bad") may shift noticeably — more popular results surface. Acceptable for the kind of user the search UI serves (fans looking for a podcast/guest by name, not academic search).
- **No tuning knobs exposed via env var or config UI.** Constants live in code; adjusting them requires a redeploy. Deliberate — keeps the PR small, and the expected tuning cadence is "set once, revisit in weeks" not "adjust daily".

## Out of scope (future work)

- **Nominations search endpoint** (`/api/v2/search/nominations`) — different code path, separate PR if desired.
- **Click / page-view signal** — Project B, separate spec. Will add a new indexed field + extend this same `function_score` by one more `rank_feature` clause.
- **Recency decay** — boost podcasts that have published recently (weekly show vs. dormant feed). Not in scope; would need a `last_episode_at` field in the index.
- **Empty-query browse mode changes** — preserved as-is. If in the future we want the browse list also re-ranked by the same popularity formula, that's a separate decision.
- **A/B experimentation framework** — currently tune-by-redeploy is fine. Growth-stage experimentation would come later.

## Rollout

1. PR against `develop`.
2. Merge PR to `develop`. Auto-deploy to staging runs the new query shape against `dev_podcasts_active` / `dev_speakers_active`.
3. Smoke-test on staging with known queries — "bad friends", "joe rogan", "lex fridman", common speaker names.
4. Merge `develop` → `main` for prod deploy.
5. Post-merge spot-check on dlogos.xyz: the "Bad Friends" query Santino/Lee should be top-1.
6. Monitor for a few days. If results feel too popularity-heavy (common name → only mega-popular podcast shown), drop boosts to ~6 / 3 / 5.

## Verification

- **Build:** `npm run build` passes.
- **Type check:** `npx tsc --noEmit` clean.
- **Unit:** if jest coverage exists around `elasticsearchService.ts`, add a spec asserting the three new `rank_feature` clauses appear in the search body — plus a test that `buildSortOptions(..., hasQuery=true)` returns only `[_score DESC]`.
- **E2E smoke:** curl (or Node one-liner) against prod ES for "bad friends", assert Santino/Lee top-1.
- **Regression smoke:** curl for a few clear-winner queries ("joe rogan", "lex fridman", "huberman") — confirm they still return sensibly.

## Rollback

Revert the PR. No data changes, no index changes — reverting code restores prior behaviour instantly.
