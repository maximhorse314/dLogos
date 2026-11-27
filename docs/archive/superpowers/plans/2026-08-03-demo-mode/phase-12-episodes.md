# Phase 12: Episodes

Status: Done. Episode pages now render a full product experience from fixtures.

## What changed

- `mocks/demo/fixtures/episodes.ts`: one fully-processed JRE episode ("John Carmack on
  AGI, Doom, and Building Alone", `campaign_guest_profile_id` = Carmack so the guest
  tie-in card renders) + 4 takeaways, 5 chapters, 2 fact-check claims (verified/context
  with sources), 4 transcript segments. Columns mirror migrations 20260610200000
  (episodes) + 20260612200000 (pipeline) + 20260702150001 (claims).
- `fixtures/index.ts`: `episodes` now populated (was known-empty []); moved
  `episode_takeaways/chapters/claims/transcript_segments` from the ledger into fixtures.
  Ratings/comments/saves stay empty.
- `OUT_OF_DEMO_SCOPE.tables`: the fixtured 4 removed; remaining episode tables stay
  ledgered with sharper reasons (podcast_episodes = legacy taddy table; podcast_moments,
  episode_jobs, episode_comment_likes/reports = off the demo episode page).

## Why it "just worked"

`loadEpisodePage` reads podcasts (have) + episodes (now fixtured) + takeaways/chapters/
claims (fixtured, and already try/catch-degrading) + ratings (empty). The lazy RSS
`feedSync` is gated on `podcast.feed_url`, which the demo podcast fixtures don't set - so
no external feed fetch. No handler code needed; pure fixtures through the generic builder.

## Verification

Episode page 200 in DEMO_STRICT with zero unmocked throws; transcript API returns
segments; screenshot confirms title, key takeaways, fact-checked claims (verdicts +
sources), chapters, transcript, rating widget, guest tie-in card all render. 79 demo
tests, tsc clean. AI "ask"/"generate" on the page is the LLM boundary (out of scope).
