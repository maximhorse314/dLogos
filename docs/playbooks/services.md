# Playbook: services

Business logic lives in `services/` as plain async functions over Drizzle that throw `AppError`.
The same function serves the page's SSR wave, the Server Action that paginates or mutates, any
API route that must stay, and ops-runner. The mechanics behind CLAUDE.md §3 rules 3 and 4.

Status: Drizzle since the nomination pilot (PR 6); throwing services, `callService` and `guard`
since the architecture revision's foundation (2026-10-16; reference: `services/feedback` and the
sponsor brief action). Services not yet converted keep `ServiceResult` and the Supabase query builder
until the sweep reaches them (the shrinking allow-lists, docs/tech-debt.md).

## 0. Services own the business logic

The rule behind CLAUDE.md §3 rules 3, 4 and 14, stated here once; the other playbooks link here.

- **All business logic lives in a service.** Not in an action, a loader, a route, `app/_shared/lib`,
  a `lib/` helper or a wrapper file. Pages, Server Actions, the routes that stay, ops-runner and the
  worker all call the same function.
- **A service is a sensible grouping of related business logic:** one feature and its data model,
  several functions; not too broad, not too narrow, never organised around routes. Two routes can be
  one service. **Never duplicated:** the same concept never lives in two services, and a flow that
  needs another flow's behaviour calls that flow's function (an email-only sign-up on an existing
  account calls `services/auth` `sendEmailSignInCode`).
- **Core + variants.** A business rule lives in **one core function** that takes data parameters
  (`isPublic`, `signer`, `attribution`), never a `kind`/`mode` switch. Each use case is a **thin
  exported variant** that fixes the policy (its inputs, preconditions, fixed values) and calls the core.
  A **different operation is its own function** in the service it belongs to; it may compose a
  variant, never be a mode of the core. Example: `services/votes`, core `recordSignature(tx, …)`
  (dedupe, invite code, numbering, insert); variants `castPublicVote`, `castPrivateVote`,
  `addVoteAsAdmin`; `services/catalysts.claimCatalyst` writes the claim and calls `castPublicVote(tx, …)`
  in the same transaction (in code since 2026-10-16: [votes](../features/votes/architecture.md), with `importVote`,
  `castBackerVote` and the list core `listSignatures`). Also `services/feedback`, core `recordFeedback`, variant `recordInquiry`.
- **Extend a function before adding one; never copy business logic.** A new need on an existing
  read or write first extends that function: one more column, an optional parameter, a richer return
  (`pledgedCentsQuery`, the rule behind `getPledgedProfileIds` and the supporter lists' flags, returns
  each signer's cents *and* latest pledge time, BLD-2578; it did not gain a twin that repeats its filters). Two functions that would repeat the same filter, rule or
  calculation share it through an extracted function, and that function exists only once a second
  caller needs it. Use an optional parameter, or a factory where callers fix a policy, to keep the
  service small, but keep each function to one use case: when an option makes a function branch into
  two operations that are not deeply the same, it is two functions (a `mode` flag is the sign). Judge
  each one: a function that only renames another, or holds one line of logic, is not worth its name.
- **Services throw.** They return plain data and throw `AppError(code)` (`lib/errors`, codes in the
  one registry `lib/errors/registry.ts`) when the operation did not happen. Unexpected errors propagate
  raw. No `ServiceResult`, HTTP status, user message, `console.error` or try/catch-to-envelope. An
  outcome the caller branches on ("already voted", `isNew: false`) is data, not an error.
- **Services know no framework.** No `next/*`, `react` or `@/app/**` import (ESLint
  `dlogos-boundaries`); dependencies come in as arguments (`db: Db` first; Stripe, Storage, Mux,
  OpenAI from their lazy factories). **Services never check roles** (CLAUDE.md §3 rule 19): who may
  call is the action's `guard` (`role`, `podcastRole`); ownership that is part of the write (the fan's
  own row) stays in the service. A service you touch that still checks a role (`requireHubRole`,
  `requireDlogosAdmin`, `isStaffEmail`, `canManage`) hands the check to its actions' guards in that PR
  ([actions.md](actions.md) §2, tech debt "Role checks still in services").
- **Heavy SDKs load on use.** A third-party SDK (Stripe, OpenAI, Anthropic, Apify, PostHog, Resend,
  supabase-js, Elasticsearch, Mux) is never a top-level value import in a module a page's server graph
  reaches: types through `import type`, the value through `await import()` inside the async function
  that uses it (`services/search/client.ts`), or `require` inside a sync factory
  (`lib/pledging/stripe.ts`). `mocks/demo/**` behind `isDemoMode()` is required inside the branch, never
  imported at the top. Prefer `import()` for a large package: a `require` still lands in the route's
  eager chunks (Elasticsearch, 1.3 MB). Why: Turbopack evaluates every module a barrel re-exports, so a
  write path's SDK is paid by every page that reads from that service on every cold instance (−211 ms
  of the nomination page's cold module boot, 2026-10-21).
- **Drizzle only.** supabase-js only for Auth and Storage; no `hasDb()` fallbacks. Enforced: `boundaryAllowlists.test.ts` lists who builds a supabase-js client, and `noPagesRouterDeps.test.ts` fails if any module the App Router reaches calls `.from("<table>")` (Storage's `.storage.from` is fine).
  The files still on it are listed in `eslint.allowlists.json` (shrink only, docs/tech-debt.md).
- **Functions, constants and modules; no classes** (only `AppError`).
- **Callers run a service through `callService`** (§5): Server Actions ([actions.md](actions.md) §2),
  SSR loaders and the routes that stay ([API playbook](../features/api/playbook.md)). Server Actions are
  the default door; an API route only when nothing else can work (an outside caller, an HTTP-only need). A service never bends to an outside caller's contract: the kept route maps the service's result to the caller's unchanged shape ([api playbook](../features/api/playbook.md#kept-routes-guardrequest--callservice--toresponse)).
- **External work still goes through a service**: `services/opsRunner/` for seeding, admin operations
  and jobs; the service decides whether work runs in process or in ops-runner
  ([ops-runner playbook](../features/ops-runner/playbook.md)).
- **ops-runner runs these same services** (since 2026-10-16): its jobs import `@/services/<feature>`
  and call them through `callService`, so a rule ops-runner applies is the app's function, never a
  copy. Whatever a service imports at the top level must be a package ops-runner declares (its
  `ownDependencies.test.ts`); a Next- or Vercel-only helper stays behind a lazy `require`
  ([ops-runner playbook](../features/ops-runner/playbook.md)).
- **Deprecated code is marked, kept and never used from `app/**`:** the `// DEPRECATED (architecture v2,
  <date>): …` header and `@deprecated` JSDoc; removal is its own PR.

## 1. Shape

```
services/<feature>/
  index.ts        # the public surface; the only import callers use
  types.ts        # the types the service owns
  reads.ts        # queries (split further by concern when it grows)
  writes.ts       # mutations and transactions
  __tests__/
```

- `(db: Db, input) => Promise<Output>`; a transaction across services passes `tx` as the `db`.
- Errors are registry codes (`ERRORS`: `invalid_input`, `sign_in`, `forbidden`, `not_found`,
  `conflict`, `rate_limited`, `unavailable`, `internal`, …); a feature adds its own code to the same
  registry (`nominee_unresolvable`), never inline. Codes are stable strings, never sentences.
- A single-function helper with no structure may stay flat (`services/<name>Service.ts`).
- Shared constants (providers, categories, prompt keys) live in the contract files and are imported.
- `ServiceResult` / `serviceOk` / `serviceFail` / `sendServiceResult` / `unwrapServiceResult`
  (`lib/api/serviceResult.ts`) are `@deprecated`: kept working until the sweep converts their callers.

## 2. One parameter shape for lists

Every list read takes the same optional shape with service-owned defaults, so a page's first
page, a swap action's page 3 and an API route's filtered list are one call:

```ts
type ListQuery<F, S extends string> = {
  filter?: Partial<F>;        // the subject's narrowing keys (podcastId, nomineeProfileId | null, tab)
  sort?: S;                   // an allow-listed sort key
  cursor?: string | null;     // opaque keyset cursor (sort key + id), never an offset
  limit?: number;             // clamped to the service's max
  withCount?: boolean;        // first page only; totals are the expensive half
  include?: readonly string[]; // opt-in per-row joins (submitter, boosted, viewerState)
};
```

- Each list service applies its defaults, parses and clamps the query with zod and writes its
  own Drizzle query (no shared helper; e.g. `services/votes/reads.ts`).
- A list belongs to a **subject**, never a page: signatures take `(podcastId, nomineeProfileId |
  null)`; the podcast page is the broader filter, the nomination page the narrower one.
- Return `{ rows, nextCursor, total? }`. Enrichment (boosted, pledged, submitter) is computed
  against exactly this page's ids.
- Redaction lives in the projection: a private signature surfaces as "Anonymous" with no name,
  avatar or link in the function's output, never left to the caller.
- Counts count every signature, public and private (decided 2026-10-15): a private backer is
  counted, never named. A fallback whose anon key hides private rows counts on the service role
  (head counts and totals only); `services/__tests__/pglite/privateCounts.pglite.ts` pins it. A
  tally tied to a named person (a fan's own vote total, a Featured Fans board) counts public
  signatures only, since there the number would name the backer.
- Viewer-specific state (`hasVoted`) is a separate small function over the page's ids, never a
  column in the shared list ([caching.md](caching.md) §5). It includes the viewer's own private
  signatures: read on the service role, filtered to the server-verified identity (`signer_id` or the
  cookie's address), never on the anon key, whose RLS hides them.
- **People: id in, slug out** (CLAUDE.md §3 rule 17, [people-identity](../features/people-identity/architecture.md)).
  A service takes a person as a profile id (`nomineeProfileId`, `speakerProfileId`, `actor`) and
  returns their `slug` for links; a URL's slug is resolved to the id inside the statement that reads by it (`IdRef`, §4), never by a
  separate read first. It never takes,
  matches or keys a person by `x_handle` or `username`, and never falls back to them when an id is
  missing (an X-less nominee has no handle; a handle changes). `x_handle` is returned only to be shown.
  A lookup by handle is allowed only where the handle comes from X (the X sign-in, a catalyst claim,
  an X vote import, finding or creating the profile of an X account), and that file is listed in
  `eslint.allowlists.json` `peopleByHandleAllowed` with its reason. `username` is never written for a
  reserved person and is read only to resolve an old `/profiles/<username>` link.

## 3. Drizzle

- **Client**: `db/pool.ts` `createPool` opens one node-postgres pool over `poolOptions(url)`, which
  `db/client.ts` wraps in Drizzle (`connectLive`, `getDb`) (`max` 10 on the transaction pooler, else 5;
  `connectionTimeoutMillis` 10 s, `idleTimeoutMillis` 5 s) per instance (a build worker, a Fluid Compute instance), over the Supabase
  **transaction pooler** (port 6543; ops-runner's URL is the session pooler), registered with
  `attachDatabasePool` (`@vercel/functions`: a Fluid instance waits for its idle connections to
  close before it suspends, so the idle timeout is short, as Vercel's guide advises). The URL is
  server-only env; an `sslmode` in it keeps libpq's meaning (`uselibpqcompat`), and a URL without one
  connects in plaintext (node-postgres's default).
- **Each caller has its own role, which carries its statement limit** (2026-10-29). The pool asks for
  none: Supavisor's transaction mode drops startup parameters (a 15 s `statement_timeout` read `2min`
  through 6543, 2026-10-21), and a `SET` on a pooled connection leaks to its next client. So the limit
  is a role setting (`20261029180000_app_database_roles.sql`): the Next app connects as `dlogos_web`
  (8 s per statement, 8 s per lock wait: a stalled read hands its Postgres connection back in
  seconds), ops-runner as `dlogos_ops` (60 s, 15 s: a long job is many short statements). Both are
  members of `postgres` with its privileges (its tables, RLS skipped as their owner's member, every
  trigger as before); pg_cron, migrations and the dashboard stay on `postgres`. Separate roles also
  name the caller in `pg_stat_activity.usename` (Supavisor pools per role). A new caller gets its own
  role in a migration; the rollout (password, URL) is in `deploy.md`, "The app's database roles".
  Least privilege is still optional (`docs/tech-debt.md`, "The app's database roles are members of `postgres`").
- **Why node-postgres, not postgres.js (2026-10-16).** With prepared statements off (required:
  Supavisor's transaction mode does not keep protocol-level named statements, [Supabase docs](https://supabase.com/docs/guides/troubleshooting/disabling-prepared-statements-qL8lEL)),
  postgres.js sends a parameterised query as Parse + Describe, waits for the parameter types, then
  Bind + Execute: **two round trips** (`describeFirst` in `postgres/cjs/src/connection.js`).
  node-postgres sends unnamed Parse, Bind, Describe, Execute, Sync in one flight: **one**. Measured
  through a 60 ms-RTT proxy (PGlite behind a wire server): a two-param Drizzle select 134 → 77 ms
  (2 → 1 round trips), a new connection 4 → 2 round trips (no `fetch_types` query), a 17-read
  `Promise.all` 560 ms (pool 5) → 159 ms (pool 10).
- **Drizzle over the pooler vs supabase-js (measured from iad1, 2026-10-21).** A new pg connection
  265–280 ms (no TLS) or 397–415 ms (TLS), then 66–70 ms per query; supabase-js (HTTPS to Supabase's
  edge, PostgREST holds the database pool) 107–303 ms new, 87–291 ms warm. Once connected Drizzle is
  faster per query; only connection setup costs more, so a warm server's first wave must not open new
  connections (§4). Other serverless options weighed: a reused pool on Fluid (`attachDatabasePool`,
  ours), functions next to the database (an infra setting), an HTTP driver (Supabase has none for raw
  SQL); an HTTP SQL proxy (`drizzle-orm/pg-proxy`) is possible but not chosen (security surface, an
  extra hop).
- **Never pipeline over the transaction pooler.** postgres.js sent a query with no parameters
  before the previous one answered (up to 100 deep). Through Supavisor that wedged the connection:
  two answers came back, every later query on it hung, and the stuck backend later threw a
  `57014` statement timeout into whichever client held it next (measured on the Preview pooler,
  2026-10-15: 12 concurrent parameterless selects on one connection, 2 answered; the first Preview
  build with the pooler died on it, one wedge hanging every later `"use cache"` fill). node-postgres
  never pipelines: a connection sends its next query only after `ReadyForQuery`. Keep it that way;
  never add a pipelining driver or option.
- **A transaction holds one connection for its whole body.** Drizzle's node-postgres session
  checks a client out of the pool, runs BEGIN, the work and COMMIT on it (nested transactions as
  savepoints) and releases it after. A COMMIT that Postgres answers `ROLLBACK` (a statement in the
  transaction failed and the work caught it) throws (`db/client.ts` `failSilentRollback`), never
  passes as success. Before 2026-10-16 postgres.js's own `begin` never reserved its connection under
  `max_pipeline: 0` (`UNSAFE_TRANSACTION`: every vote, pledge and claim failed on the live database
  while demo mode passed). Demo mode cannot catch a live-client bug: `liveClient.pglite.ts` drives
  the real client against PGlite over TCP (`services/__tests__/pglite/_wire.ts`).
- **Size the pool for concurrency.** A connection runs one query at a time, so the pool is the
  parallelism: ten run a page's parallel reads in one or two waves. Ten per instance on the
  transaction pooler (port 6543) stays far below its client limit (3 build workers = 30; Fluid
  instances × 10); past its own pool size it queues, it does not refuse. Any other port (ops-runner's
  session pooler, where every client connection holds a database backend) keeps five.
- **Warm a cold pool before its first wave** (`db/pool.ts` `warmConnections`; `db/client.ts`
  `warmPool` for a `Db`). A new connection is TCP plus Supavisor's SCRAM auth: 4 round trips, about
  265 ms from iad1 on a quiet instance; TLS adds 2 more (+135 ms), and Supavisor refuses direct TLS.
  It is paid inside the first wave of a cold pool. `instrumentation.ts` `register()` starts every slot
  connecting as an instance's first request is prepared; `getDb()` re-warms a pool that emptied. It opens all `max`
  slots: a query that finds no idle connection while the pool has room opens its own and waits for
  it, so a partial warm-up gains nothing for a wave that starts mid-warm. Never awaited, never throws;
  the transaction pooler only, never in demo mode, under a test runner or while a deploy prerenders.
  The live client is one per process on `globalThis` (the hook and the pages are separate module
  graphs). Through a 60 ms-RTT proxy with 4-round-trip connects: a cold wave of 7 statements 340 ms →
  233 / 138 / 79 ms when it starts 100 / 200 / 400 ms after the warm-up (warm pool: 77 ms); warming 2
  or 7 of 10 slots stays at ~320 ms until the warm-up has finished.
- **`register()` imports `@/db/pool` only.** The instrumentation hook is its own module graph:
  importing `db/client` there evaluated Drizzle, the schema and the relations a second time per cold
  instance, ahead of the first render (register → warm-up 193 → 113 ms, 2026-10-21). Keep `db/pool.ts`
  free of Drizzle and the schema.
- **A cold instance's boot, not the driver, delays its first wave.** The boot holds the event loop
  for 1.0–1.3 s and every connect step waits for it, so the first wave waits 0.6–1.0 s for connections
  however early the warm-up starts; waiting for the DNS answers in `register()` gained nothing (A/B,
  2026-10-21, reverted). The levers are the boot itself (heavy SDKs load on use, §0) and the function
  region, not the driver.
- **A full pooler.** After a refused connect (`EMAXCONN`) the warm-up backs off for `WARM_BACKOFF_MS`
  (30 s). A read makes one connection attempt, then degrades and logs. Never add retries.
- **The proxy reads through `getProxyDb()`** (`db/client.ts`: one connection, never warmed, none kept
  open) and calls `markProxyProcess()` at load, because Next runs `register()` in the proxy's own
  function too and would open the pages' whole pool there. Never call `getDb()` from `proxy.ts`.
- **Keep-open is production only** (`poolOptions`, `VERCEL_ENV=production`). Every Preview shares the
  staging pooler (200 clients); 7 kept per preview instance filled it on 2026-10-21 (`EMAXCONN`), and
  production keeps 10 (below).
  Previews close idle connections after 5 s, so a preview visit after a pause reconnects, and
  production's keep-open numbers cannot be measured on a preview.
- **Keep connections open between visits.** With only the 5 s idle timeout every visit after a pause
  reconnected (7 connections, ~0.3 s on the first wave, ~0.57 s per uncached render). On the
  transaction pooler the pool keeps `KEEP_OPEN` = 10 open (`min` = `max`: every connection), so a warm
  server's whole first wave runs on open connections (§4, "A warm server's first wave fits the
  connections it keeps open"; the engineer's decision of 2026-10-21, to measure first: at 7, the
  widest wave then, a 10-wide wave sent 3 reads to new connections, 302–414 ms each). The kept
  connections stay open while the instance is suspended. On the Preview they answered after 10 s,
  60 s, 5 and 10 min idle (0 new connections, the first wave 343–425 ms → 70–80 ms); after 20 min
  Vercel had replaced the instance (a cold start). A pool unused for `STALE_AFTER_MS` (15 min) is
  replaced before use, so a socket dropped meanwhile never fails a statement. A cold instance's first
  wave gains little (the boot, above); the later waves of that request reuse the connections.
- **Pooler client slots, worst case.** Production: `10 × busy page instances + KEEP_OPEN (10) × idle
  page instances (live, suspended, or discarded until the pooler notices the dead socket) + 1 × busy
  proxy instances + 30 per deploy building (3 build workers × 10) + 5` (ops-runner, if it shares the
  limit). With `KEEP_OPEN` = `max` an idle page instance holds as many slots as a busy one. Previews:
  the same with no idle term, summed over every preview on the staging pooler. Limits 200 (Micro) …
  800 (Large): with one deploy building, at most 16 page instances on Micro, busy or idle
  ((200 − 30 − 5) / 10; about 17 without ops-runner's 5), 76 on Large. Raising `KEEP_OPEN` or `max`
  is a pooler-capacity decision: redo this sum first.
- **Pool size stays 10** (measured 2026-10-20 on the route's render over the wire, 500 ms per round
  trip): an uncached first visit's first wave holds 19–23 statements, so on 10 it spills into one more
  wave (content-rich pair 4 waves, pledge pair 8); 15 saves that wave for the pledge pair only, 20 for
  both (3 and 7), 25 no more than 20. One wave is one round trip (~65 ms iad1 → us-west-1), and a
  larger pool doubles the peak slot use (`20 × instances`) while the pooler's own backend pool
  (Supavisor `pool_size`) caps how many of those statements run at once anyway. Narrow the first wave
  (fold its reads into the page's bundles, §4 rule 2a) instead.
- **Schema is generated, never written** (strict, the engineer's rule of 2026-10-15: no agent or
  person edits `db/schema.ts`, `db/relations.ts` or `db/demoSchema.generated.ts` by hand). They come
  from `drizzle-kit pull` against a database that applied every migration: `npm run db:schema`
  locally (`supabase start`, needs Docker), or CI (`db-schema.yml`), which runs on every push that
  touches `supabase/migrations/**`, `db/**` or the schema scripts, skips in seconds when
  `db/schema.fingerprint` shows the schema is current and untouched, and otherwise commits the
  regenerated files to the pushed branch itself (a PR on `main`/`develop`). `npm test` fails when a
  generated file no longer matches the fingerprint (a hand edit). Two branches that each add a
  migration always conflict on the generated files when merged (at least the fingerprint): resolve
  by taking either side whole (`git checkout --ours db/schema.ts db/relations.ts
  db/demoSchema.generated.ts db/schema.fingerprint`), never by editing the conflict, and push; the
  merge brings the other branch's migrations, so CI regenerates and commits the right files. Add the migration, push, and let CI write the schema. Supabase SQL
  migrations stay the only way the schema changes; `drizzle-kit generate/migrate/push` are never used.
  `scripts/db-schema-fix.mjs` patches only what drizzle-kit 0.31 still gets wrong, each fix naming
  its upstream bug; drop a fix once drizzle-kit fixes it.
- **Reads**: relational queries (`db.query.<table>.findMany({ with, where, orderBy, limit })`)
  for page shapes; the query builder for every other query: joins, aggregates (`groupBy`,
  `having`), CTEs (`db.$with(...)` + `db.with(...)`), set operations (`union`, `unionAll`),
  `exists`. The `sql` template only for a **fragment** the builder can't express (`GREATEST(...)`,
  `count(*) over ()`, `jsonb_build_object(...)`, a cast), each typed (`sql<T>`), **never a whole
  query** (`db.execute(sql\`...\`)` escapes the schema's types: a renamed column would not fail
  tsc). Engineer's rule, 2026-10-16. Example: `services/seeding/overview.ts`. Trap: Drizzle writes
  a CTE's *computed* column as its bare alias (`"ts"`, not `"cte"."ts"`), so give every computed
  CTE column an alias unique across the query (table columns keep their qualifier).
- **Writes**: `db.transaction(async (tx) => …)` replaces multi-statement RPCs. Return the
  canonical row the page renders, so an action can reconcile without re-reading.
- **A write is one statement when it can be.** Each statement is atomic on its own, so a
  transaction (BEGIN + COMMIT, two more round trips; a savepoint pair when nested) is only for writes
  that must land together. Fold read-then-write into the write: `insert … on conflict … returning`,
  the row it depends on in a CTE, a foreign key instead of an existence read, no read-after-write
  when `returning` has it, an id minted by the caller to tell new from existing. Examples:
  `votes.recordSignature`, `catalysts.recordRally`, `topics.voteTopic`, `favorites.addFavorite`;
  round trips per write are pinned in `services/__tests__/pglite/nominationWrites.pglite.ts`.
- **No new RPCs, no new views.** Existing RPCs retire as their service replacement lands
  (§6). The pledge engine calls none either (§7).
- **No new indexes.** The route doc records the implied ones (`(subject, sort key, id)`
  composites, partial variants for predicate filters, covering columns). Verify with
  `EXPLAIN (ANALYZE, BUFFERS)` on a preview branch before any is created; these pages have
  been payload-bound, not query-bound.
- **Join people on their id columns** (`nominee_profile_id`, `speaker_profile_id`, `profile_id`),
  never `eq(profiles.xHandle, …)`, `eq(profiles.username, …)` or a `<table>.xHandle` match, raw SQL
  included. A table keyed only by `x_handle` needs a migration adding the profile id before its reader
  converts. The ESLint / jest guard `peopleByHandle` (`scripts/boundaries.js`) fails a new one;
  today's are a shrink-only list ([audit](../features/people-identity/audit.md)).
- **Authorization stays in the service.** The role bypasses RLS like the service-role client
  did; a write on a manager's behalf checks the grant (`services/podcasts` `canManage`) for the
  subject the action is bound to, never an id from the client.

## 4. Writing a read

1. Find the subject's existing service; extend it. Search the other route docs for the same
   table before adding a function.
2. Write the rule as a builder plus runner in `reads.ts` (below); one function = one shape; first
   page only by default.
3. Project only rendered fields; redact in the projection.
4. Return the rows; throw `AppError` only when the read cannot answer (`not_found` for a missing
   subject). The loader runs it through `callService` and its `degrade()` picks the fallback.
5. Unit test against PGlite with the generated schema and a fixture (§8), or a `Db` fake for
   pure logic.
6. Add the demo-mode entry (§8).

### The data path: two waves, builders, page bundles (`db/bundle.ts`, 2026-10-20; two waves 2026-10-22)

The engineer's rules for every page read and every action, stated here once ([page.md](page.md) §4 and
CLAUDE.md §3 link here). Every statement is a network round trip (60–125 ms from a Vercel function in
iad1 to the database in us-west-1), and a page costs one round trip per **wave** of reads that wait on
each other.

**Two waves per request.** The goal is the lowest hero paint (and FCP) on a first visit, not the
fewest waves.

- **At most two waves per uncached request.** A third only as an exception recorded in the route doc
  ("The waves") with its reason; there is none today. A read that would come third is started earlier
  instead: a viewer read whose hole renders inside a wave-2 section starts from the viewer model in wave 2
  (the Shape section's, `startShapeViewerPage`), and a cheap cached read a wave-2 answer might ask for
  starts in wave 2 for everyone (/home's trending deck).
- **Wave 1 is the top of the page:** the gate / entity statement that paints the hero and the frame,
  plus a viewer statement only where its parts paint above the fold (the stars, the episode's saves, a
  poll's own vote). Keyed by the request's slugs (the verified viewer for a viewer statement).
- **Wave 2 is everything else** (content, lists, the board, discovery, live counts, below-the-fold
  viewer parts, the page's instance-wide reads), started once wave 1 has SETTLED, answered or failed: a
  failed gate never stops wave 2, and never holds it longer than wave 1. It runs on the connections wave
  1 opened, and is still keyed by the slugs (no read waits for wave 1's ids).
- **Mechanism** (`app/_shared/lib/waves.ts`): the page's `firstWave.ts` starts the top's statement through
  `startWave1(read)`; every other loader's `cache()`d statement entry starts through `inWave2(read)`. The
  barrier is per request (React `cache()`): a Server Action, a loader called alone (a test) or a
  `"use cache"` body has none and starts at once. Live reads keep the `inRequestRender()` rule (rule 2).
- **Evidence** (the waves × pool experiment, podcast page, warm visits, n = 48 each, 2026-10-22): the
  gate alone first cut the hero 1657 → 1529 ms (p = 0.013) and the gate statement 184 → 94 ms (beside
  its five siblings it waited in the pooler / database, not the pool); the last region was unchanged
  (2203 → 2211 ms). The production pool stays as it is (10 opened at boot, `min` 10, `max` 10, idle 5
  s): keeping 3 cost the last region 750 ms.

1. **A page-load bundle takes the keys the request already has** (the route's slugs, and the verified
   viewer for viewer bundles) **and resolves ids inside its own statement** (`IdRef`: slug → id join).
   It never waits for another read to hand it ids. Ids are passed in only where they are already in
   hand: Server Actions bound to the page's ids, writes, and runners called with ids from the same
   statement's result. Why: an in-statement slug → id join is an indexed lookup costing almost nothing;
   a separate round trip costs a full network wave (60 ms or more, iad1 → us-west-1) before anything
   else can start. Mechanism: builders filter on `IdRef` (`string | SQL`, `db/bundle.ts`); the
   nomination pair is `NominationKeys`, and `nominationKeys(ref)` (`services/nominations/pairKeys.ts`)
   passes `NominationIds` through or turns the page's slugs (`NominationPair`) into two scalar
   subqueries on the unique slug indexes, each run once by its statement.
2. **No page read waits on another read's answer; wave 2 waits only for the wave-1 barrier.** Count
   waves, not just statements: five statements in parallel are one wave; one statement that needs
   another's answer first is two. Each page's `<page>Waves.pglite.ts` counts a whole uncached first
   visit (layouts, page, `generateMetadata`) and holds it to at most two waves, wave 1 to the top's
   statements (by their SQL, each read alone) and each wave within the kept connections (rule 2a); its
   `<page>Reveal.pglite.ts` holds the hero to wave 1 alone and every wave-2 read to start as wave 1
   settles. The nomination page: 2 waves, signed out and in; its own statements per wave [1, 4] signed
   out, [2, 5] signed in.
   - The wave count proves the reads start together, not that the regions show independently:
     each region also awaits only its own reads ([page.md](page.md) §2, "Each boundary awaits only
     what it renders"; measured by reveal order, [page.md](page.md) §13).
   - Live (uncached) reads start in wave 2 on a request render (`inRequestRender()`,
     `app/_shared/lib/renderKind.ts`), never in a prerender, which would abort them; the holes,
     which Next renders only after the cached stage, find them in flight.
2a. **A warm server's first wave fits the connections it keeps open, and so does its second**
   (`KEEP_OPEN`, 10 in production, §3). Count the page's own statements per wave on a warm server, where
   the root layout's reads and the page's key-less reads (site-wide lists, app switches) are cached
   instance-wide: each must find an open connection, because a statement past them opens a new one
   (TCP, TLS, the pooler's auth: 260–414 ms iad1 → us-west-1) while the others answer in one round
   trip. Wave 2 reuses wave 1's connections, so the widest wave is the one to fit. Leave headroom: the
   nomination page's widest is 4 of 10 (wave 2), plus its two instance-wide reads on a cold instance.
   To narrow a wide wave, fold reads that already land together into one statement:
   - **Only within one cache tier and one key** (entity, content, live, viewer; the route's slugs):
     never across tiers, which have different lifetimes and render paths ([caching.md](caching.md) §1).
   - **Only reads whose regions reveal together anyway**, or where the cost is accepted and recorded
     in the route doc's reveal table: a region reading one part of a merged statement awaits the whole
     statement (its slowest part).
   - **Mechanics:** the parts are the owning services' column builders (`<thing>Columns(db, keys)`,
     `jsonRows(<thing>Query(...))`, `jsonOne(...)`) in one `runBundle`, each mapped by the mapper its
     runner uses (`to<Thing>(raw)`), so the runner, the Server Action and the merged statement share
     one rule. A read that was a whole `runBundle` of its own becomes columns + mapper + a thin runner.
     A part that must sit beside a head row (the core's) rides as nested columns of that select. One
     `"use cache"` body caches the merged statement; a `cache()`d accessor per part keeps each region
     awaiting only its part's promise, and every caller of the statement goes through one `cache()`d
     entry (two cached-body calls are two statements).
   - **Prove it:** byte parity of every part against its runner and the frozen oracle, through both
     drivers; `EXPLAIN` the merged statement at production volume against its parts (a part that is
     cheap alone must not make the head region slower: the og facts' signature `count` became an
     `exists`, 12 → 0.1 ms); the wave test asserts the page's own first-wave count.
   - Examples (`getNominationPageEntity`: core + the og:image facts; `getNominationSectionPages`: the
     cause and four sections' first pages; `getNominationPageContent`: sections, discovery, Deep Dive),
     measured in [nomination.md](../routes/nomination.md), "The bundle map".

**Bundles, builders, runners.**

3. **Specialized page-load bundles, balanced.** One bundle per page region: what a region shows,
   read together in one statement (the leaderboard with its counts and fan faces; the Voices first page's
   media and links as one list, media first). Not one giant query (the hero would wait for the footer),
   not many tiny ones (bundling lost, steps repeated). The cache tiers (entity, content, live, viewer:
   [caching.md](caching.md) §1) stay separate statements, and each hole's bundle is one statement. A
   hidden section's column is left out, not read.
4. **Builders, written once in the owning service, reused.** The same builder serves the page bundle
   and the runner behind pagination, tabs, filters, sorting and Server Actions. A rule (scope, filter,
   sort, page, visibility, redaction) exists once; a second copy is deleted, never kept in sync.
   - **Builder** (`<thing>Query(db, input)`): an unawaited Drizzle select carrying the whole rule, in
     two steps: an inner select of the narrow sort keys and ids with `where`, `order by` and `limit` (a
     top-N over an index), then the outer select that joins what the row shows over those rows only.
     The row is flat columns through `jsonFields({ key: column })`, or one SQL-built row (`jsonObject`,
     nested parts as `case when ... then json_build_object(...) end`) under `rowColumns(row, order,
     total)` (`n` numbers the page's rows only).
   - **Mapper** (`to<Thing>Row(raw)`): the TypeScript the rule cannot do in SQL (a link fallback, a page
     path, ISO times); `rowOf` when the row is already final.
   - **Runner** (`list<Thing>(db, input)`): `pageOf(await builder, mapper)`, one statement. A page past
     the end has no row to carry the total; only then does it count again.
   - **Bundle**: ``runBundle(db, { a: jsonRows(qA, sql`s.n`), b: jsonOne(qB) }, ctes)``, each column
     mapped with the same mapper. A step that needs another's rows (the money flags over a supporters
     page) reads it as a CTE (`db.$with`) in the same statement. A correlated part (the core's sponsors,
     hosts, pledge totals) references the head row's columns.
5. **Page first, count separately.** No `count(*) over ()`, `row_number()` or any window over the whole
   match before the `limit`: it sends every matching row through the joins, the JSON and a full sort.
   The total is `countOf(table, where)`, an uncorrelated scalar count over the same `where`, run once by
   the statement (index-only where an index fits). Measured at production volume (20k signatures on one
   pair): a window on the inner select took the sections bundle from 33 to 97 ms; the two-step builder
   with `countOf`, 27 → 21 ms.
6. **One round trip per query; a write is one statement when it can be,** a transaction only when
   writes must land together. node-postgres sends a query in one flight; postgres.js with prepared
   statements off describes first (two). Mechanics: §3 ("Why node-postgres", "A write is one statement").

7. **Layout and site-wide reads: one statement per lifetime** (2026-10-21). What the root and app
   layouts and their regions read on every page (the footer's strip and constellation, the root
   prefetch's saved-page picks) is the same for every visitor and page, and on a cold instance it runs
   in every uncached render's first wave beside the page's own reads. Fold it into one statement per
   cache lifetime, two at most (a `deploy` one and a short-lived one), through the owning services'
   builders (`getDiscoveryBundle`, `services/discovery/bundle.ts`), in one `"use cache"` entry with that
   lifetime (`nullOnFailure`), `cache()`d per request (`app/_shared/lib/shellReads.ts`). Each region
   keeps its own cached body over its part (the strip's picture checks, the prefetch's pick rule), so it
   awaits only its part and the merged statement; a failed bundle fails each body (held for seconds),
   never baked for the tier. No viewer data in it (the shell's viewer is the browser's, [caching.md](caching.md)
   §3). The parts run one after another inside the statement, so its database time is their sum (7
   parts at 40k signatures on PGlite: 368 ms as 7 statements, 373 ms as one): fine for regions below
   the fold or not shown, never for an above-the-fold read. Before: 7 statements; after: 1
   (`layoutWaves.pglite.ts`, parity `shellBundle.pglite.ts`). The entries: [caching.md](caching.md) §4,
   "The App Shell's site-wide reads".

**Prove it.**

8. **Measure first visits** as [page.md](page.md) §13 says (waves and statements per hole, then wall
   time). `EXPLAIN` each new statement at production volume and check its index use. **Parity tests against frozen oracles:** every bundle and
   runner byte-identical to the read it replaced, on PGlite through both drivers
   (`services/__tests__/pglite/nominationBundles.pglite.ts`, its frozen `_oracle/`).
   - An awaited row is keyed by the select's field keys, a JSON row by the SQL aliases: keep each key
     equal to its alias. `jsonValue` keeps a string-mode timestamp as Postgres's text and a numeric as its
     digits inside JSON (`::text`); `count(*)` is a string awaited and a number in JSON, so `Number()` it.
   - In a single-table select Drizzle writes a top-level column of a `sql` field unqualified; never put
     an outer table's column there (in a correlated builder, reference the outer row in `where` or inside
     a nested fragment).

## 5. Writing a write, and calling it

1. Parse input in `guard` (the action or route), not the service; the service receives typed data.
2. `db.transaction`; every invariant inside it (unique constraints, conditional updates, idempotency
   keys). If it must be true when the call returns, it is in the transaction; if it may lag or fail
   silently, it is a side effect.
3. Return the canonical row; throw `AppError` when the write did not happen.
4. Callers: `callService(service, input, effects)` (`lib/services/callService.ts`) injects `db`, runs
   the service and calls `effects(outcome)` on success and failure (`{ ok: true, data } | { ok: false,
   error }`). It reports every unexpected error itself (`reportError`, `lib/errors/report.ts`), so no
   call site forgets; on failure it rethrows the `AppError` with the message `effects` chose, marked
   `handled`. If `effects` throws, it is reported and the defaults stand: a completed write never turns
   into a failure. Side effects (analytics, notifications, share cards) live in `effects`, never in the
   service ([actions.md](actions.md) §5). Next's own errors (`redirect`, `notFound`) pass through.
5. Loaders: `callService` inside `degrade()`; it logs before an error leaves a `"use cache"` body
   (Next sanitizes errors there in production).

## 6. Retiring an RPC

1. Write the service function (reads: §4; writes: §5) and its test.
2. Point every caller at it: page loaders, Server Actions, the API route (which now only
   parses and `sendServiceResult`s).
3. When no code calls `.rpc("name")`, drop the function in a migration (ordering check,
   preview branch) and remove its demo handler.
4. Record what the RPC bundled that the service now splits (above-the-fold vs slow slices).

Inherited list to work through (39 RPC names in use at 2026-10-09, counted from
`app/`, `lib/` and `services/`): the nomination page bundles (`get_nomination_page_core` /
`_sections` / `_discovery` / `_viewer` / `_boosting` / `_pledging` / `_beneficiary`),
`get_podcast_page_bundle`, `get_podcast_nomination_votes` (+ `_count`, deprecated),
`get_nomination_counts_v2`, `get_topics_with_stats`, `get_topics`, `get_user_list`,
`get_podcast_list`, `get_global_metrics`, `get_user_activity_feed`,
`get_podcast_activity_feed`, `get_kol_activity_feed`, `get_podcast_engagement_metrics`,
`get_nomination_field_counts`, `get_nomination_boost_summary`,
`get_nomination_boosted_profile_ids`, `create_nomination_signature`,
`generate_nomination_invite_code`, `claim_catalyst_research`, `get_petitions`. Each feature's
tech-debt lists its own.

Callers retired by `services/discovery` (PR 10: the landing, `/explore`, `/podcasts`,
`/speakers`): `get_podcast_nomination_votes` (grouped by show and nominee, windowed, by show or
by nominee), `get_podcast_engagement_metrics`, `get_user_list`, `get_global_metrics`,
`get_topics_with_stats` (the landing's featured slides) and the questions read. The pre-Drizzle
fallbacks to them in `lib/load-*` were deleted on 2026-10-16 (Drizzle only).
`get_public_pledge_activity` is no longer called (2026-10-16: `listPublicPledgeActivity`, §7).

Callers retired in PR 11 (the site footer, the marketing pages, `/blog`, `/polls`):
`get_podcast_nomination_votes` (the five persona pages' rankings, through
`legacy/pages-router/lib/load-speakers` / `legacy/pages-router/lib/load-podcasts`), `get_global_metrics` (their totals),
`get_nomination_counts_v2` (the `/for-hosts` search's guests per show), `get_user_list` and
`get_podcast_list` (the footer's constellation, through the nominate rails), and the browser's
`/api/v2/podcasts?search=`, `/api/v2/profiles/search`, `/api/v2/feedbacks` (the sponsor brief and
the claim dialog), `/api/v2/podcast-nomination-votes/count` + `/api/v2/topics` (the claim dialog's
counts) and `/api/v2/polls/[slug]/vote` calls. The services that replace them: `services/discovery`
(`listFeaturedNominations`; the showcase, folded in as `showcase.ts`), `services/blog`, `services/polls` (`db.ts`)
and `services/feedback`. Their pre-Drizzle fallbacks (`lib/load-showcase.ts`, `lib/load-blog.ts`,
the App Router's use of the Supabase half of `services/polls`) were deleted on 2026-10-16; the
Supabase half itself went in the services sweep (one Drizzle stack, `services/polls/db.ts`).

Callers retired in the sweep's P3 (discovery, spin, search, web people search): the activity
feeds `get_user_activity_feed`, `get_podcast_activity_feed`, `get_kol_activity_feed` (one core,
`services/discovery` `listActivity`, keyset cursors), the rankings `get_podcast_nomination_votes`,
`get_podcast_list`, `get_user_list`, `get_global_metrics`, `get_podcast_engagement_metrics`,
`get_user_activity_metrics` and `get_topics_with_stats` (one ranking core per subject:
`rankNominations`, `rankPodcasts`, `rankSpeakers`), plus every server-to-self HTTP call in the area
(Spin's production profile lookups, the from-web mint). RPCs untouched.

Callers retired in PR 16 (no `.rpc(` left in `app/**` outside the frozen pledge loaders): the
nomination page's `get_nomination_page_core` / `_sections` / `_discovery` / `_viewer`
(`services/nominations` `core.ts`, `sections.ts`, `discovery.ts`, `viewer.ts`), the podcast page's
`get_podcast_page_bundle` (`services/podcasts/bundle.ts`), `get_topics_with_stats`
(`services/topics` `listTopicsWithStats`), `get_nomination_counts_v2` (`rankPodcastNominees`),
`get_nomination_field_counts` (`listPodcastCardsBySlug`), `get_podcast_nomination_votes_count`
(`getFanVoteCounts`) and `get_podcast_nomination_votes` for `/og` (`getGuestShareSubject`, retired with `/og` on 2026-10-14). The
RPC fallbacks in `services/<feature>/legacy.ts` were deleted on 2026-10-16. The nomination page's pledging and boosting bundles stayed frozen RPCs, called
unchanged through `services/pledgeStats/nominationPage.ts` until 2026-10-16 (now `services/pledges`, §7).

## 7. The pledge engine on Drizzle

The engine was unfrozen on 2026-10-16. Its logic lives in `services/pledges` (pledges, consent,
lifecycle, charge, the public reads, the beneficiary tiers, decline recovery) and `services/boosts`
(checkout, status, the boost reads); `lib/pledging/*` keeps the engine's money mechanics that are not
yet services and its pure helpers (fee and earmark arithmetic, consent text and hash, the copy
register). Plan, RPC-by-RPC table and parity plan: [drizzle-migration.md](../features/pledging/drizzle-migration.md).

- **No pledge RPC is called.** Each one the app called has a Drizzle replacement that mirrors it step
  for step: `claimPledgeForCharge` (`charge.ts`: one transaction, the pledge `FOR UPDATE`, the fifteen
  refusals in the SQL's order as values, the attempt key reserved `on conflict do nothing`, the
  guarded transition), `revokePledgeRow` (`revocation.ts`), `stagePledgesForConfirmedEpisode`,
  `cancelPendingReminderRows`, `refreshOrganizationTotals` (`lifecycle.ts`), the predicates
  (`predicates.ts`: `countsPublicly`, `onLeaderboard`, `freezesBeneficiary`, the episode fact, the
  closure, the pledging switch) and the public reads (`public.ts`, `beneficiaryReads.ts`,
  `services/boosts/reads.ts`). The SQL functions stay in the database (no migration drops them);
  pg_cron, the expiry sweeper and the communications drainer still call their own.
- **Parity is proven, not argued.** Each replacement has a PGlite test that loads the RPC's latest
  definition from `supabase/migrations` (`services/__tests__/pglite/_pledgeDb.ts`) and runs both on the
  same rows: answers and the rows they leave behind must be equal (`pledgeMoneyParity`,
  `pledgeReadsParity`, `pledgeBeneficiary`, `pledgeShowcase`). Change a money function only with its
  parity case. The rest of the engine (draft, consent, ledger, charging, recovery, revocation,
  lifecycle, outbox, notifications, every webhook handler) is characterized on PGlite rows the same
  way (`services/__tests__/pglite/{pledge*,preparePledge,stripeWebhook*}.pglite.ts`): faults and races
  are provoked for real (triggers, a renamed table, concurrent inserts), never a mocked call chain. A
  function that calls Stripe is a core `xxxWith(db, stripe, input)` the suites drive with a recording
  fake, plus the `xxx(db, input)` wrapper over `getStripe()`. Concurrency cannot be run on PGlite (one connection); it rests on `FOR UPDATE` plus the
  guarded `WHERE`, as in the SQL.
- **What still uses supabase-js**: `auth.getUser` in `services/pledges/backer.ts` (Auth). The vote gate
  reads `services/votes` (`getViewerSignature`); the backing vote is `castBackerVote`. Everything else in `services/pledges` and `services/boosts` is Drizzle; `lib/pledging`
  holds only pure rules and client helpers.
- **Callers.** Pages read through loaders over `callService`; every money Server Action is `guard` +
  `callService` (`app/(app)/pledges/_lib/actions.ts`, `app/_shared/pledges/actions.ts`,
  `app/(standalone)/nominate/_lib/moneyActions.ts`). The nominate pledge actions hand the service a
  `backer` resolver over `requireFan`, so the saving gate is still checked before identity (the
  engine's order), and limit on the route's per-show key with `limit()` once the pair resolves. Money ownership is Supabase-user
  keyed: a money action passes the fan's access token (`app/_shared/lib/fanAccessToken.ts`) as
  `guard`'s `token` with `auth: "fanToken"` (`fanId`); the identity cookie, which the email-only login
  can mint, is never proof for money. A boost's attribution may use the cookie (it never was proof). One
  read-only exception (2026-10-22, the lead's review): a server render may read the fan's OWN pledges
  keyed by the cookie's verified-user claim (`ServerIdentity.supabase_user_id`, signed in by a deep
  sign-in only) through `verifiedBackerRef`, which re-checks that the user is still the profile's linked
  one inside the statement ([auth playbook](../features/auth/playbook.md), "The verified-user claim").
- **Refusals** are `AppError`s whose code is the refusal's own registry code
  (`pledgeRefusal(code, details?)`, `services/pledges/refusal.ts`; codes, statuses and default
  sentences in `lib/errors/pledging.ts`). Services carry no user text. The envelope's `error` is that
  code and the action's `effects` fires the refusal event with it as `error_code`, words success,
  words a code its own way where its surface needs to (the revocation's per-state sentence from
  `details.state`, the retry screen's claim sentences), and reports an `internal` or 5xx refusal
  itself (`callService` reports only what is not an `AppError`).
- **Routes.** Only the Stripe webhook stays HTTP (`keep`): `guardRequest` with `raw` (the body is
  read once, as text, for the signature) → `Stripe.webhooks.constructEvent` → `callService(handleStripeEvent)`
  → `toResponse` with Stripe's replies (200 / 400 `Invalid signature` / 500 so Stripe redelivers). The five money routes the pages called
  (`pledges/[id]/{retry,update-card}`, `podcasts/[id]/{boost-history,boost-summary,pledge-leaderboard}`)
  went to `legacy/app-router/api/` with their HTTP tests on 2026-10-16; their service cases moved to
  `services/__tests__/pglite/pledgeCharging.pglite.ts`.
- **Money is never optimistic.** Nothing says a pledge or a boost happened before the server's row
  says so (the screen shows the request in flight, then the server's row); the vote a pledge stands
  on may show at once ([actions.md](actions.md) §4).

## 8. Demo mode and tests

- Drizzle services run in demo mode on **PGlite** (Drizzle's `pglite` driver): the generated
  schema's tables, indexes and FKs are created from `drizzle-kit export`, the demo fixtures
  are inserted, and `db/client.ts` returns the PGlite handle when `DEMO_MODE=1`. No
  extensions, functions or triggers: derived columns come from the fixtures; writes in demo
  do not fire triggers, which the demo-mode playbook already accepts.
- Until the PGlite path lands (nomination pilot), a Drizzle service is listed in
  `mocks/demo/OUT_OF_DEMO_SCOPE.ts` with the reason "Drizzle; PGlite pending".
- Unit tests in `services/__tests__/` run on the same PGlite setup with a minimal fixture,
  so a query is tested against real SQL semantics. Pure logic takes a `Db` fake.
- `coverage.test.ts` keeps enforcing that every table a Drizzle service touches has a fixture
  or a ledger entry.

## 9. Traps

- `SECURITY DEFINER` functions bypass RLS; a nested one that relied on RLS to hide a column
  (`voter.email`) published it. Redaction is re-applied in the projection, never inherited.
- A server-to-self HTTP call to `/api/v2/*` shares one rate-limit bucket for every viewer
  (the server's IP). Call the service.
- `jsonb_agg` has no `LIMIT`; limit an ordered subselect and count with `countOf`, never a window (§4).
- Offset paging over an actively written list duplicates and skips rows; use keyset cursors.
- A plpgsql bundle runs its statements serially (cost = sum); parallel calls cost the max.
  Cut slow slices into their own calls.
- Reads were silently permission-denied under the wrong Supabase client and swallowed by
  `Promise.allSettled`. With Drizzle, grants on the app role are the equivalent: a missing
  grant must fail loudly in tests.
- `nomination_signatures` is the vote source; `podcast_nomination_votes` is deprecated and
  never read or written.

### Production scale (2026-10-29)

The 2026-10-29 release saturated the production disk (IOwait ~95%) and was rolled back; staging,
a fraction of the size and behind the site wall, never showed it. Production has ~2.8M `podcasts`;
staging has thousands. Every read and every write a page starts is written for production's size
and for crawlers, who visit every page, cached or not.

1. **No exact count of a big table.** `count(*)` over `podcasts` read ~2 GB per call. A total of a
   big table is the planner's estimate (`services/discovery/rankings.ts` `estimatedRows`,
   `pg_class.reltuples`), as the Pages-era count was (PostgREST `count: "estimated"`). A count is
   always narrowed by an indexed `where`. Build-enforced: `noWholeTableCounts.test.ts` (its `BIG`
   list names the big tables; add one when it grows past ~1M rows).
   *Proposal, not yet a rule (2026-10-30):* a filtered total of a big table (equality on
   low-cardinality columns) is the planner's estimate from `pg_stats` (`estimatedProfilesEither`,
   first used for the site totals' `speakers`). Per-column statistics cannot see how two columns
   overlap: an `OR` of correlated columns takes `max(a, b)`, never the planner's `a + b − ab`. Before promoting it, measure the estimate against the
   exact count on production; the next agent that works on it or sees its effect asks the engineer.
2. **Every read on a page path is served by an index at production size.** A filter, join or
   order on a column without a supporting index is a full scan there, even when staging answers in
   milliseconds. `ILIKE` uses no btree index; an `id` tie-break added to an order the index does not
   carry turns a top-N read into a sort of the table. Check the plan (`EXPLAIN`) against
   production's row counts, not staging's timings.
3. **A write a page view starts is claimed once across instances, in the database.** Work in
   `after()` from a render runs for every visitor on every instance. Claim it with one statement
   that only the due visit can win (`claimEpisodeCatalogSync`: an `UPDATE … WHERE due RETURNING`),
   never a per-instance memory map, and write nothing when nothing changed (`onConflictDoUpdate`'s
   `setWhere … is distinct from …`). Build-enforced: `readPathWrites.test.ts` registers every such
   `after()` with its claim.
4. **A cached read that times out must not refill in a loop.** `nullOnFailure` holds a failure
   for seconds, and its timeout does not cancel the query: a read slower than
   `HELD_READ_TIMEOUT_MS` (30 s) under load restarts on the next visit while the last one still
   runs (statements stop at the role's 2 min; tech debt "A held read's timeout leaves its query
   running"). A cached read is fast at production size, or it does not ship.
5. **No `ILIKE` on a big table; a name match is `lower() =` over an index.** A person by exact name
   is `services/profiles/names.ts` `nameIs` (`idx_profiles_name_lower`), a show by exact name
   `lower(name) =` (`idx_podcasts_name_lower`), a text search Elasticsearch's. Background jobs count:
   ops-runner, the worker and the search sync share production's disk with every page. The
   2026-10-29 Query Performance put `profiles` name `ILIKE`s at a quarter of database time and the
   search sync's full `podcasts` rebuild at a seventh, and the saturated disk stalled Supabase Auth's
   own commits. Build-enforced: `noBigTableIlike.test.ts` (`BIG`: `podcasts`, `episodes`, `profiles`).
   An index such a fix needs is the one exception to "no new indexes" (CLAUDE.md §3 rule 4): a
   migration with the production measurement it answers, reviewed like any architecture decision
   (`20261029150000_profiles_name_lower_index.sql`, `20261029150100_podcasts_updated_at_index.sql`).

## 10. Learned in the pilot

- **Generating the schema needs Docker**, so it runs in CI (`db-schema.yml` starts Supabase,
  applies every migration, pulls, fails on drift, uploads the `drizzle-schema` artifact). On a
  machine without Docker, push and take the artifact.
- **`drizzle-kit pull` needs four fixes**, applied by `scripts/db-schema-fix.mjs`: an undefined
  `users` (auth.users) for foreign keys, a table naming itself in its own constraints, tables
  whose keys reference each other (a TypeScript cycle, broken by typing the constraints
  callback), and index operator classes attached to the wrong columns (all defaults, so
  dropped). `drizzle-kit export` prints int8 bounds through a JS number; the script restores them.
- **`drizzle-kit pull` is not deterministic in order.** Tables, relations, constraints and foreign
  keys come back shuffled between runs on the same database, so the CI drift check compares
  each file as sorted lines (`scripts/db-schema-compare.mjs`) and fails only on content. It
  failed four PR runs on order alone before this (2026-10-09).
- **One round trip instead of two waves.** The gate joins both slugs and reads the count and the
  hidden flag as correlated subqueries. The Supabase version needed two dependent waves.
- **Errors thrown inside `"use cache"` reach the caller sanitized in production** ("An error
  occurred in the Server Components render…"). Never signal with an error message; return a value
  and pick the lifetime (`cacheLife("seconds")` for a miss, the tier's profile for a hit).
- **Drizzle only (2026-10-16).** `DATABASE_URL_POOLER` is required in every environment (local dev:
  the staging pooler URL, or demo mode on PGlite); `getDb()` throws without it. There is no
  `hasDb()` and no supabase-js fallback: a converted read has one implementation ([deploy.md](../../deploy.md)).
- **PGlite fixtures load in object order, which ignores foreign keys.** A child row inserted
  before its parent was dropped without a sound (podcast hosts, PR 7); `db/demo.ts` now retries
  failed rows until no more load. Every PGlite test asserts that each related row its query
  joins was actually loaded, so a fixture gap fails the test instead of passing on an empty join.
  A check constraint drops a row the same way: the demo episode's `transcript_source: "demo"`
  kept it and its whole breakdown out of PGlite until the episode gate's test (PR 9).
- **PGlite does not run under jest** (its loader needs native ESM). Drizzle service tests run
  under Node's test runner on PGlite: `npm run test:pglite` (`services/__tests__/pglite/*.pglite.ts`).
- **A list a static page renders is aggregated at build; its counts are read per card.** The
  discovery rankings group the whole of `nomination_signatures` (deploy tier, once per build);
  the cards' live holes read counts and tickers for exactly their ids through a request-scoped
  batch (`app/_shared/lib/liveBatch.ts`), so a page of holes is three or four statements.
- **Demo queries must look like I/O inside Next.** A synchronous fake makes Cache Components
  treat `Date.now()` in a handler as prerender work and fails the build; the demo store now
  resolves after a macrotask when `NEXT_RUNTIME` is set (`mocks/demo/supabase/io.ts`).
- **A cached miss keeps 5 minutes (2026-10-16).** A `"use cache"` read that answers "no such row"
  caches it as `MISS_LIFE` (`{ stale: 30, revalidate: 30, expire: 300 }`), never `"seconds"`: Next
  drops entries expiring in under 300 s between a build's warming and final prerender ("Unexpected
  cache miss after cache warming"). `"seconds"` stays for a failed read ([caching.md](caching.md) §1).
