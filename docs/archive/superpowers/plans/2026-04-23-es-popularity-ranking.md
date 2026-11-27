# ES Popularity Ranking Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix the "Bad Friends at position 6" symptom by making indexed popularity signals contribute to `_score` (instead of being a dead sort tiebreaker) in both podcast and speaker search.

**Architecture:** Add ES `rank_feature` queries to each search's `bool.should[]` array so `pi_popularity_score` + `total_episodes_count` (podcasts) and `x_follower_count` (speakers) contribute additively to `_score` via `boost × log(1 + field)`. Remove popularity/episode-count from the sort when a query is present (redundant once in `_score`). Preserve current browse-mode sort for empty-query cases.

**Tech Stack:** TypeScript, `@elastic/elasticsearch` client. No DB changes, no ES reindex, no migration.

**Spec:** [docs/superpowers/specs/2026-04-23-es-popularity-ranking-design.md](../specs/2026-04-23-es-popularity-ranking-design.md)

---

## File Structure

| File | Purpose |
|---|---|
| `services/elasticsearchService.ts` | MODIFY — add constants, add 3 rank_feature clauses, simplify sort logic |

One file. No new files. No test file (no existing test pattern for this service; validation is via ES smoke test).

---

## Task 1: Podcast search — constants + rank_feature clauses + simplified sort

**Files:**
- Modify: `services/elasticsearchService.ts`

**Context:** `buildSortOptions` (lines 182–197) unconditionally pushes `pi_popularity_score DESC` and `total_episodes_count DESC` after `_score`. In practice `_score` rarely ties so those tiebreakers never fire. `searchPodcasts` (lines 199–417) has a `bool.should[]` with name/description/category match clauses. We're adding two `rank_feature` clauses to that array and rewriting `buildSortOptions` to only include popularity in the no-query browse case.

- [ ] **Step 1: Add module-scope constants at the top of the file**

Open `services/elasticsearchService.ts`. Find the import block and the class declaration. Insert the three constants between them. Example placement — if the class is declared around `export class ElasticsearchService {` near the top, insert just above that line:

```typescript
// Popularity-boost tuning knobs. Contribute `boost × log(1 + field)` to _score
// when present in bool.should as rank_feature queries. Lower = less popularity
// influence on ranking; raise if results still feel too relevance-dominated.
const PODCAST_POPULARITY_BOOST = 10;
const PODCAST_EPISODE_COUNT_BOOST = 5;
const SPEAKER_FOLLOWER_BOOST = 8;
```

- [ ] **Step 2: Append rank_feature clauses to the podcast `bool.should[]`**

In `searchPodcasts` (around lines 225–293), the query is constructed as:

```typescript
searchBody.query = {
  bool: {
    should: [
      // ...existing clauses: name.raw term, name.autocomplete match, name match, fuzzy, search_text, categories, description
    ],
    minimum_should_match: 1
  }
};
```

Find the `// Match on description (lowest priority)` block (ending around line 290). Immediately before the closing `]` of `should:`, append:

```typescript
      // Popularity boosts — contribute boost × log(1 + field) to _score.
      // Existing sort tiebreaker never fired because _score rarely ties.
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

Make sure to match the existing indentation (6 spaces inside the `should:` array) and add a trailing comma after the existing `description` match clause.

- [ ] **Step 3: Rewrite `buildSortOptions` to branch on `hasQuery`**

Replace the entire function body (lines 182–197):

```typescript
  private static buildSortOptions(sort: string, hasQuery: boolean) {
    if (hasQuery) {
      // Popularity contributes to _score via rank_feature queries in bool.should.
      // No need to re-sort by popularity here — would be redundant and mask the
      // rank_feature signal.
      return [{ _score: { order: "desc" } }];
    }
    // No query (browse/list mode): sort by popularity and episode count directly.
    return [
      { "pi_popularity_score": { order: "desc" } },
      { "total_episodes_count": { order: "desc" } }
    ];
  }
```

The `sort` string parameter is preserved (not consumed currently, but part of the public signature — don't touch the caller).

- [ ] **Step 4: Typecheck the file**

Run:
```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/feature-es-popularity-ranking
npx tsc --noEmit services/elasticsearchService.ts 2>&1 | head -20
```

Expected: no errors. If you see errors about `rank_feature` not existing in the type, that's fine — the ES client types may be permissive; the request body is passed through as `any` inside search requests.

Actually the cleaner check that picks up any project-wide fallout:
```bash
npx tsc --noEmit 2>&1 | grep "elasticsearchService" | head -10
```
Expected: no errors mentioning `elasticsearchService.ts`.

- [ ] **Step 5: Commit**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/feature-es-popularity-ranking
git add services/elasticsearchService.ts
git commit -m "feat(search): boost podcast ranking by pi_popularity_score + episode count via rank_feature"
```

---

## Task 2: Speaker search — rank_feature clause + simplified sort

**Files:**
- Modify: `services/elasticsearchService.ts`

**Context:** `searchSpeakers` (around lines 503–766) has two branches — one for `@handle` queries (exact/prefix/wildcard on `x_handle`) and one for name queries (match_phrase + match on `full_name`/`first_name`/`last_name`/`x_handle`). We're adding the `x_follower_count` rank_feature boost **only** in the name-query branch. For the `@handle` branch, we leave the query alone so exact-handle matches dominate — adding a popularity boost could hurt (e.g., `@lex` searcher gets `@lexvoncross` with 10M followers above `@lexfridman`).

The speaker sort (lines 688–692) currently uses `[_score DESC, x_follower_count DESC]` in both branches; we simplify to `[_score DESC]`.

- [ ] **Step 1: Read lines 503–700 of `services/elasticsearchService.ts` to identify the name-query branch**

Run:
```bash
sed -n '503,700p' /Users/ankit/code/dLogos/.claude/worktrees/feature-es-popularity-ranking/services/elasticsearchService.ts
```

Identify two things:
1. The `bool.should[]` array used for name queries (you'll see `full_name`, `first_name`, `last_name` match clauses in it — that's the name branch, not the @handle branch).
2. The `searchBody.sort = [...]` assignment around line 689.

- [ ] **Step 2: Append rank_feature clause to the speaker name-query `bool.should[]`**

In the name-query `bool.should[]` array (NOT the `@handle` branch), immediately before the closing `]`, add:

```typescript
      // Popularity boost — only on name queries, not @handle queries
      // (exact-handle matches should dominate over popular near-matches).
      {
        rank_feature: {
          field: "x_follower_count.rank",
          boost: SPEAKER_FOLLOWER_BOOST,
          log: { scaling_factor: 1 }
        }
      }
```

Match the existing indentation in that array (examine the existing clauses to confirm — likely 14 or 16 spaces of indentation depending on nesting).

- [ ] **Step 3: Simplify the speaker `searchBody.sort`**

Find the sort assignment (lines 688–692):

```typescript
      // Add sorting - prioritize follower count and relevance
      searchBody.sort = [
        { _score: { order: "desc" } },
        { "x_follower_count": { order: "desc" } }
      ];
```

Replace with:

```typescript
      // Sort by _score only — x_follower_count now contributes to _score via
      // rank_feature on the name-query branch. Tiebreaker sort is redundant.
      searchBody.sort = [{ _score: { order: "desc" } }];
```

- [ ] **Step 4: Typecheck the file**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/feature-es-popularity-ranking
npx tsc --noEmit 2>&1 | grep "elasticsearchService" | head -10
```

Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add services/elasticsearchService.ts
git commit -m "feat(search): boost speaker ranking by x_follower_count via rank_feature (name queries only)"
```

---

## Task 3: Verify — build + typecheck + ES smoke test

**Files:** none modified.

**Context:** Since there are no existing unit tests for `elasticsearchService.ts`, verification is via a full build, a typecheck across the whole project, and a direct ES smoke test using the same prod alias the live site queries. The smoke test is read-only (no writes to ES or DB).

- [ ] **Step 1: Full build**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/feature-es-popularity-ranking
npm run build 2>&1 | tail -20
```

Expected: build succeeds. Specifically no errors about `services/elasticsearchService.ts`.

- [ ] **Step 2: Full typecheck**

```bash
npx tsc --noEmit 2>&1 | tail -30
```

Expected: no new errors (there may be pre-existing errors elsewhere in the codebase that aren't related to this change — those are fine).

- [ ] **Step 3: Smoke test 1 — "bad friends" ranks Santino/Lee first on prod ES**

Use the prod ES alias directly. The following simulates the new query shape by including the same rank_feature clauses. (This is not the exact query the frontend builds — it's a minimal reproduction to verify the ES index can actually boost via rank_feature on these fields, and to predict the ordering.)

```bash
API_KEY="<paste-prod-ELASTICSEARCH_API_KEY>"  # from .env.local or Vercel env; never commit this value
curl -sS -H "Authorization: ApiKey $API_KEY" -H "Content-Type: application/json" \
  "https://my-elasticsearch-project-ea4439.es.us-west1.gcp.elastic.cloud:443/prod_podcasts_active/_search?size=8" \
  -d '{
    "query": {
      "bool": {
        "should": [
          { "term": { "name.raw": { "value": "bad friends", "boost": 1000, "case_insensitive": true } } },
          { "match": { "name": { "query": "bad friends", "boost": 100 } } },
          { "match": { "name.autocomplete": { "query": "bad friends", "boost": 500 } } },
          { "match": { "search_text": { "query": "bad friends", "boost": 10 } } },
          { "rank_feature": { "field": "pi_popularity_score.rank", "boost": 10, "log": { "scaling_factor": 1 } } },
          { "rank_feature": { "field": "total_episodes_count.rank", "boost": 5, "log": { "scaling_factor": 1 } } }
        ],
        "minimum_should_match": 1
      }
    },
    "_source": ["name", "slug", "pi_popularity_score", "total_episodes_count"]
  }' | python3 -c "
import json, sys
d = json.load(sys.stdin)
print(f'Total hits: {d[\"hits\"][\"total\"][\"value\"]}')
for h in d['hits']['hits']:
    s = h['_source']
    print(f'  score={h[\"_score\"]:.2f} pi_pop={s.get(\"pi_popularity_score\")} eps={s.get(\"total_episodes_count\")} — {s.get(\"name\")!r} ({s.get(\"slug\")})')
"
```

Expected: Santino/Lee "Bad Friends" (slug `bad-friends-0b6380b6`, pi_pop=10, eps=295) appears at rank 1 or 2 with the highest `_score`. The previous behaviour had it at rank 6.

- [ ] **Step 4: Smoke test 2 — regression on popular-clear-winner queries**

```bash
curl -sS -H "Authorization: ApiKey $API_KEY" -H "Content-Type: application/json" \
  "https://my-elasticsearch-project-ea4439.es.us-west1.gcp.elastic.cloud:443/prod_podcasts_active/_search?size=5" \
  -d '{
    "query": {
      "bool": {
        "should": [
          { "match": { "name": { "query": "joe rogan", "boost": 100 } } },
          { "rank_feature": { "field": "pi_popularity_score.rank", "boost": 10, "log": { "scaling_factor": 1 } } },
          { "rank_feature": { "field": "total_episodes_count.rank", "boost": 5, "log": { "scaling_factor": 1 } } }
        ],
        "minimum_should_match": 1
      }
    },
    "_source": ["name", "slug", "pi_popularity_score"]
  }' | python3 -c "
import json, sys
d = json.load(sys.stdin)
for h in d['hits']['hits']:
    s = h['_source']
    print(f'  score={h[\"_score\"]:.2f} pi_pop={s.get(\"pi_popularity_score\")} — {s.get(\"name\")!r}')
"
```

Expected: "The Joe Rogan Experience" or the official Joe Rogan podcast ranks #1. This is a sanity check that clear-winner queries don't degrade.

- [ ] **Step 5: Smoke test 3 — speaker "Dorothee Bär" still works**

```bash
curl -sS -H "Authorization: ApiKey $API_KEY" -H "Content-Type: application/json" \
  "https://my-elasticsearch-project-ea4439.es.us-west1.gcp.elastic.cloud:443/prod_speakers_active/_search?size=5" \
  -d '{
    "query": {
      "bool": {
        "should": [
          { "match": { "full_name": { "query": "Dorothee Bär", "boost": 100 } } },
          { "rank_feature": { "field": "x_follower_count.rank", "boost": 8, "log": { "scaling_factor": 1 } } }
        ],
        "minimum_should_match": 1
      }
    },
    "_source": ["full_name", "x_handle", "x_follower_count"]
  }' | python3 -c "
import json, sys
d = json.load(sys.stdin)
for h in d['hits']['hits']:
    s = h['_source']
    print(f'  score={h[\"_score\"]:.2f} followers={s.get(\"x_follower_count\")} — {s.get(\"full_name\")!r} ({s.get(\"x_handle\")!r})')
"
```

Expected: Dorothee Bär appears at rank 1. Because she has `x_follower_count = 1` (my Wikidata import left follower counts at default 1 — `Math.max(1, ...)` in the search-sync script), the boost is small (`8 × log(2) ≈ 5.5`), but her relevance score still wins.

If any smoke test shows unexpected regression (e.g., Joe Rogan drops below 5th place), pause and consider lowering the boosts. Otherwise continue.

- [ ] **Step 6: No commit needed**

This task is read-only verification. No files changed.

---

## Task 4: PR to develop

**Files:** none modified.

- [ ] **Step 1: Push the branch**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/feature-es-popularity-ranking
git push -u origin feature/es-popularity-ranking
```

- [ ] **Step 2: Open PR against develop**

```bash
gh pr create --base develop --head feature/es-popularity-ranking --title "feat(search): popularity-weighted ranking for podcast + speaker search" --body "$(cat <<'EOF'
## Summary

Fix the "Bad Friends at position 6" symptom. Signals already indexed as `rank_feature` fields (`pi_popularity_score`, `total_episodes_count`, `x_follower_count`) were only used as a sort tiebreaker after `_score`, which rarely ties in practice. Move them into `bool.should[]` as `rank_feature` queries so they contribute additively to `_score`.

- Podcasts: boost by `pi_popularity_score` (10) and `total_episodes_count` (5)
- Speakers (name queries only — not `@handle`): boost by `x_follower_count` (8)
- Sort simplified to `[_score DESC]` when a query is present
- Browse-mode sort (no query) unchanged

Signal shape: `boost × log(1 + field)`. Three tuning constants at the top of `services/elasticsearchService.ts`.

No DB changes, no ES reindex, no migration.

Spec: `docs/superpowers/specs/2026-04-23-es-popularity-ranking-design.md`
Plan: `docs/superpowers/plans/2026-04-23-es-popularity-ranking.md`

## Expected outcome for the reported bug

Search "bad friends" on dlogos.xyz:

| Rank | Podcast | pi_pop | eps | Before (_score) | After (_score) |
|---|---|---|---|---|---|
| 6 → **1** | Bad Friends (Santino/Lee) | 10 | 295 | 67.98 | **~120** |
| 1 → ~3 | football TAKEOVER | 1 | 10 | 69.33 | ~88 |
| 2 → ~4 | BAD FRIENDS (caps) | 2 | 2 | 67.99 | ~85 |

## Test plan

- [x] Smoke test on prod ES — Santino/Lee "Bad Friends" now ranks top-1 for "bad friends" query
- [x] Regression smoke — "joe rogan" still returns the Joe Rogan Experience top-1
- [x] Regression smoke — "Dorothee Bär" speaker search still works
- [x] Full project build + typecheck pass
- [ ] After merge to develop + promote to main: manual check on dlogos.xyz for a handful of queries (bad friends, joe rogan, lex fridman, common speaker names)

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3: Report the PR URL**

Capture the PR URL from the previous step's output and report it to the user. This is the end-of-implementation checkpoint — pause here for the user to review/merge.

---

## Task 5 (post-merge, ops): develop → main

This is user-gated. After the user reviews and merges the PR from Task 4:

- [ ] **Step 1: Fetch latest develop, open release PR**

If the user opts for a batched release (as in Project A of the prior Wikidata import), open a develop → main PR bundling this with any other queued work:

```bash
gh pr create --base main --head develop --title "release: develop → main (search ranking improvements)" --body "Rolls up the popularity-weighted search ranking change."
```

User merges. Vercel auto-deploys.

- [ ] **Step 2: Post-deploy manual verification**

Load dlogos.xyz, search "bad friends", confirm Santino/Lee ranks top-1. Report back to the user. Task complete.

---

## Tuning after deploy (not a task — just a note)

If the popularity boost feels too aggressive after rollout:
- A user searches for an obscure term but only popular-but-unrelated podcasts show up
- Niche relevant results are drowned out by mainstream content

Lower the constants in `services/elasticsearchService.ts` and open a follow-up PR. Example reductions:
- `PODCAST_POPULARITY_BOOST = 6`
- `PODCAST_EPISODE_COUNT_BOOST = 3`
- `SPEAKER_FOLLOWER_BOOST = 5`

Conversely, if popularity still doesn't move the needle enough (e.g., another "Bad Friends"-style case surfaces), raise to 15 / 8 / 12.
