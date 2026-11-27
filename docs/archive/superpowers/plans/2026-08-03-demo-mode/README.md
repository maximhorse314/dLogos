# Demo Mode (DEMO_MODE) - Phased Implementation Plan

Status: Planned
Owner: Varand
Branch strategy: feature branches off develop, one PR per phase (small atomic PRs, team style). Phase N+1 never starts until phase N's verification gate passes.

## Problem

We need the full frontend runnable with zero real backend so that:
1. Anyone can demo the product (nomination page, sign, vote, campaign, boost) without touching staging/prod data or needing credentials.
2. An agent can drive the full flow in a browser and eyeball every step deterministically.

## Why this shape (decision record)

- Browser-level mocking (MSW service worker) was rejected: `getServerSideProps` on the money pages (nomination, podcast, campaign) calls `supabase.from()/rpc()` directly inside the Next server (`pages/podcasts/[slug]/guests/[xHandle]/index.tsx:818`), so a service worker never sees those fetches.
- A local disposable Supabase (docker) was rejected for now: it is a real backend, needs docker, and still leaves Stripe/ES/Mux unmocked.
- Chosen: a stateful in-memory fake Supabase swapped in at the single server chokepoint every route and gSSP already flows through: `createClient` inside `services/backendAuthService.ts` (4 factories, lines 56-101). One cut covers SSR + all API routes + all 227 client fetch call sites (they call our API routes).
- Statefulness is required: signing must bump the count, boosting must show the banner. Fixtures alone can't do that; an in-memory table store can.

## Architecture summary

One demo seam per outbound boundary, each flag-gated and fail-closed:

| Boundary | Chokepoint | Implemented in |
|---|---|---|
| Supabase (server) | `services/backendAuthService.ts` factories | Phase 2 |
| Supabase (browser, auth only) | `services/frontendAuthService.ts` | not needed for anon-first demo; canned deep-login is a later extension |
| Stripe | `lib/pledging/stripe.ts` (made lazy in Phase 6) | Phase 6 |
| Elasticsearch | `services/elasticsearchService.ts` | Phase 2 (fail-closed stub only) |
| ops-runner | `services/opsRunner/` | Phase 2 (fail-closed stub only) |
| Mux / LLM | their call sites | out of scope, listed in OUT_OF_DEMO_SCOPE |

Module home (all new code):

```
mocks/demo/
  index.ts                    isDemoMode(), isDemoStrict(), entry point
  store.ts                    in-memory table store on globalThis + reset()
  supabase/
    client.ts                 fake SupabaseClient (auth/storage stubbed)
    queryBuilder.ts           generic thenable builder: from/select/eq/insert/...
    relations.ts              table -> FK map for one-level embedded selects
    rpcs/registry.ts          RPC_HANDLERS: one handler per rpc name
  boundaries/stripe.ts        fake Stripe (Phase 6)
  OUT_OF_DEMO_SCOPE.ts        allowlist: rpcs/tables/boundaries intentionally unmocked, with reasons
  fixtures/                   authored JSON seed data + index.ts loader
  __tests__/                  engine unit tests + coverage.test.ts
```

## The two guarantees that keep this maintainable

1. Fail-closed, never silent. Unmocked RPC = throw `unmocked rpc: X`. Unknown boundary = throw. Un-fixtured table = empty + one console.warn (or throw when `DEMO_STRICT=1`, used by CI and agent runs). Nobody debugs a mysteriously empty page.
2. Build-enforced coverage. `coverage.test.ts` scans app code for every `.rpc("X")` literal and fails `npm test` unless X is in `RPC_HANDLERS` or in `OUT_OF_DEMO_SCOPE` with a reason. Same pattern as `ops-runner` `debugFixtures.test.ts`. Coverage is structural, not remembered.

## Phases

| Phase | File | Deliverable | Gate |
|---|---|---|---|
| 1 | [phase-1-engine.md](phase-1-engine.md) | Store + query builder + unit tests, pure lib, zero app wiring. Arch doc created (Status: Planned) | DONE: 48 tests green |
| 2 | [phase-2-seam.md](phase-2-seam.md) | DEMO_MODE flag, chokepoint swap, fail-closed stubs, OUT_OF_DEMO_SCOPE, coverage test | DONE: boot-verified hermetic, 53 tests, build clean |
| 3 | [phase-3-nomination-read.md](phase-3-nomination-read.md) | Core fixtures + nomination page RPC handlers | DONE: nom pages + home render clean, strict-mode too, 66 tests |
| 4 | [phase-4-interactions.md](phase-4-interactions.md) | Sign/vote reflect-back, share/page-view writes, /api/dev/reset | DONE: 12 -> sign -> 13 -> dedup -> reset -> 12; share+topic vote 201 |
| 5 | [phase-5-campaign.md](phase-5-campaign.md) | Campaign page read + sign | DONE: renders strict-clean, 8 -> sign -> 9 -> reset -> 8 |
| 6 | [phase-6-boost.md](phase-6-boost.md) | Lazy Stripe factory + fake checkout | DONE: $125 -> boost -> $150 -> reset -> $125, rally modal on return |
| 7 | [phase-7-verification.md](phase-7-verification.md) | Agent full-flow run + runbook in arch doc | DONE: full-flow.mjs 10/10 PASS on cold strict server |
| 8 | [phase-8-discipline.md](phase-8-discipline.md) | CLAUDE.md checklist, arch doc finalized + indexed, tech-debt entries | DONE: checklist live, enforcement dry-run bit, dir deletion waits for merge |
| 9 | [phase-9-auth-and-coverage.md](phase-9-auth-and-coverage.md) | Deep-login (canned X/Google OAuth + OTP theater) via the browser-client seam; crawl-surfaced coverage fixes | DONE: full-flow 11/11 incl X login; X+OTP UI-verified, 69 tests |
| 10 | [phase-10-table-coverage.md](phase-10-table-coverage.md) | Build-enforce `.from()` table coverage; ledger the 55 used-but-unseeded tables | DONE: 71 tests, dry-run bites, foundation for blind-spot cleanup |
| 11 | [phase-11-search.md](phase-11-search.md) | Fake Elasticsearch: in-memory search over the store (podcast search no longer 503s) | DONE: rogan->JRE, carmack->Carmack, 79 tests |
| 12 | [phase-12-episodes.md](phase-12-episodes.md) | Fixture a processed episode + breakdown (takeaways/chapters/claims/transcript) | DONE: episode page full render strict-clean, guest tie-in |
| 13 | [phase-13-blog.md](phase-13-blog.md) | Fixture blog posts/categories/tags -> /blog list + post pages | DONE: list + posts strict-clean, 80 tests, builder not(in) |
| 14 | [phase-14-admin.md](phase-14-admin.md) | Admin dashboard | DONE (decision: SKIP - internal ops tool, ledgered, unlock path documented) |

## Known risks (named up front)

- RPC handler logic can drift from the real SQL. Acceptable: demo needs plausible, not exact. Drift that matters shows up in eyeballing.
- Fixtures are a second source of truth. Optional later tool: staging-snapshot importer to regenerate them. Not in this plan.
- Coverage scan only catches static `.rpc("literal")` names. Dynamic rpc names are rare here; noted in the arch doc.
- Embedded select strings (`select("*, nominee:profiles(...)")`) are the hardest part of the fake. Scope: one level deep via `relations.ts`, loud-throw on anything deeper.

## Plan maintenance

- Tick the Gate column and set Status at the top of each phase file (Planned -> In progress -> Done) as work lands.
- Per repo SOP, when the feature set is complete this plans dir gets deleted; `docs/features/demo-mode/architecture.md` is the durable record.
