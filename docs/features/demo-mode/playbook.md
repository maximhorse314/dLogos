# Playbook: demo mode

`DEMO_MODE=1` runs the whole app with no real backend. Architecture:
[architecture.md](architecture.md). Drizzle services run on PGlite (`db/demo.ts`): the generated
DDL (`db/demoSchema.generated.ts`) plus the same fixtures, NOT NULL columns without defaults
relaxed (no triggers run but `profiles_auto_slug`, so a new profile has a page), arrays inserted natively, JSON as text, rows that fail on
foreign-key order retried until no more load. A table whose DDL PGlite
rejects (pgvector, a generated column) is skipped. `npm run test:pglite` runs service tests on
it. Inside Next, demo Supabase queries resolve after a macrotask (`mocks/demo/supabase/io.ts`)
so Cache Components treats them as I/O. Every write through the Supabase fake is copied into PGlite
(the store's write mirror, `db/demo.ts` `mirrorDemoWrite`), so a route's write (a sign-in's
profile, a share) is there for the Drizzle services; a Drizzle write is not copied back, so check a
Server Action's result on what the page reads. `POST /api/dev/reset` resets the store and rebuilds
PGlite.

## Demo Mode (`DEMO_MODE`)

Run the whole app with **zero real backend** (no Supabase, no Stripe, no creds) — for
demos and for agents driving the full user flow in a browser. `DEMO_MODE=1` swaps the
`backendAuthService` factories to a stateful in-memory fake (`mocks/demo/`) seeded from
authored fixtures; writes reflect back in-session; `POST /api/dev/reset` restores the
baseline. Architecture + runbook: `docs/features/demo-mode/architecture.md`.

### MUST FOLLOW: keep demo mode working when you touch data

1. **New table read/write:** add or extend `mocks/demo/fixtures/` (+ a `relations.ts`
   entry if the table is used in embedded selects), OR list the table in
   `OUT_OF_DEMO_SCOPE.tables` with a reason. `coverage.test.ts` fails `npm test` until
   you pick one (any `.from("table")` must be seeded or ledgered) — build-enforced, same
   as rpcs. Direct table ops need nothing else; the generic query builder covers them.
2. **No `.rpc("X")` call:** app code calls no database function (CLAUDE.md §3 rule 4, since
   2026-10-16); `coverage.test.ts` fails `npm test` on one. A read or write is a Drizzle
   service, which runs on PGlite in demo mode.
3. **New external boundary** (payment, search, media, AI, **auth**): add a flag-gated
   fake under `mocks/demo/boundaries/` or a fail-closed guard at its service
   chokepoint. Never let demo mode silently reach a real host — and never construct
   your own `createClient`/`new Stripe` in a route (use the `backendAuthService` /
   `getStripe()` factories, which carry the demo seam). Note there are **two** client
   seams: the server store (`backendAuthService`) and the browser auth client
   (`frontendAuthService`, gated on `NEXT_PUBLIC_DEMO_MODE`) — client-side OAuth/OTP
   lives in the latter.
4. **Before PR:** `DEMO_STRICT=1` + walk your feature (or run
   `node mocks/demo/verify/full-flow.mjs`, `DEMO_BASE_URL` for another port) — no unmocked
   throws; `npm test` green. A step of the journey that changes (a selector, an action) is
   updated in the script in the same PR.
5. Handler math is **plausible-not-exact by design**; if drift starts to matter, log
   it in `docs/tech-debt.md` rather than perfecting SQL parity.
