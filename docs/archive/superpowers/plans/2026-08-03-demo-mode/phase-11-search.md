# Phase 11: Search (Elasticsearch faked)

Status: Done. The most visible demo dead-end: phase 2 disabled ES, so podcast search
hard-503'd (`podcasts/index.ts` returns 503 when `isAvailable()` is false - no DB
fallback, unlike speaker search which had one). Now the search bar returns real results
from the store.

## What changed

Faked at the elasticsearchService seam (the ES boundary), not per-route:

- `mocks/demo/boundaries/elasticsearch.ts`: `demoSearchPodcasts` / `demoSearchSpeakers`
  do an in-memory AND-token substring match over the store (podcasts by name+description
  +host; speakers = reserved-or-kol profiles by name+handle, with `is_kol` narrowing).
  Return shapes mirror `ElasticsearchResponse` / `SpeakerSearchResponse`.
- `services/elasticsearchService.ts` demo guards: `isAvailable()` -> true (else the
  route 503s); `searchPodcasts`/`searchSpeakers` (static) delegate to the boundary;
  `indexPodcast`/`indexSpeaker` -> no-op success (nothing to write to; search reads live
  from the store). `initializeClient` still never constructs a real client in demo.

Speaker search already had a DB fallback that ran against the store, so it half-worked
already; this makes both paths first-class and consistent.

## Verification

API-proven (browser UA): `?search=rogan` -> Joe Rogan Experience; `?search=acquired`
-> Acquired; `profiles/search?name=carmack` -> John Carmack; all filtered correctly,
zero errors. The header search is a Cmd+K palette (not a plain input) - not driver-tested
at the UI level, but the endpoints it calls are proven. 8 new boundary unit tests
(token AND-semantics, cross-field match, empty-query-returns-nothing, is_kol filter,
pagination). 79 demo tests total, tsc clean.
