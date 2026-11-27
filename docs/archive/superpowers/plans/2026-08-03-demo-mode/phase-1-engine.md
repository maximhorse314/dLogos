# Phase 1: The engine (store + query builder), pure and unit-tested

Status: Done (48 engine tests green; tsc clean except pre-existing V3SectionNav error on develop; no app files touched)
Depends on: nothing. No app code is touched in this phase.

## Goal

A standalone in-memory fake of the Supabase client surface the app actually uses, fully unit-tested before anything is wired. If this block is solid, every later phase is fixtures + small handlers.

## Files (all new)

- `mocks/demo/index.ts` - `isDemoMode()` (`process.env.DEMO_MODE === "1"`), `isDemoStrict()` (`process.env.DEMO_STRICT === "1"`)
- `mocks/demo/store.ts`
- `mocks/demo/supabase/queryBuilder.ts`
- `mocks/demo/supabase/relations.ts`
- `mocks/demo/supabase/rpcs/registry.ts` (empty registry this phase)
- `mocks/demo/supabase/client.ts`
- `mocks/demo/__tests__/queryBuilder.test.ts`
- `mocks/demo/__tests__/store.test.ts`
- `docs/features/demo-mode/architecture.md` (Status: Planned) + register it in `docs/README.md` (repo SOP: doc starts with the design)

## Design

### store.ts

- `Map<tableName, Row[]>` where `Row = Record<string, unknown>`.
- MUST live on `globalThis.__demoStore`. Next dev compiles routes into separate bundles and hot-reloads modules; a plain module-level singleton would give each route its own store and votes would "disappear" between requests. This is the number one trap of this whole build.
- API: `seed(fixtures)`, `reset()` (re-seed from original fixtures), `table(name)` (returns live array), `snapshot()` for tests.
- Unknown table on read: return `[]` + `console.warn("[demo] un-fixtured table: X")` once per table. When `DEMO_STRICT=1`, throw instead. Rationale: a generic table read is structurally fine with no rows, but an agent run (strict) should fail loudly. RPCs always throw when unmocked, in both modes, because they encode business logic.

### queryBuilder.ts

A thenable chain (awaiting resolves `{ data, error, count }`), mirroring postgrest-js semantics for the subset the app uses:

- entry: `from(table)` then `select(cols, { count?, head? })`, `insert(rows)`, `update(vals)`, `upsert(rows, { onConflict? })`, `delete()`
- filters: `eq`, `neq`, `in`, `is`, `gt`, `gte`, `lt`, `lte`, `ilike` (implement `%` wildcards; note g21, some handles are stored with `@`), `or(rawString)` (parse only `col.eq.val` segments, throw on anything else), `not`
- modifiers: `order(col, { ascending })`, `range(from, to)`, `limit(n)`, `single()`, `maybeSingle()`
- `single()` with 0 rows returns `{ error: { code: "PGRST116" } }` like real postgrest; `maybeSingle()` returns `{ data: null }`. Several routes branch on this, get it right.
- `select` column parsing: plain columns, `*`, and ONE level of embedded resources (`nominee:profiles(id, name)`) resolved through `relations.ts` (a hand-written `{ table: { fkColumn: { references: table, column } } }` map). Any select segment the parser does not understand: throw `unparsed select: <segment>`, never guess.
- Everything is wrapped in a Proxy: any method name we did not implement throws `unmocked builder method: X`. Fail-closed at the method level too.
- Writes mutate the store array in place. `insert` auto-fills `id` (uuid) and `created_at` (ISO now) when absent, since routes rely on DB defaults.

### client.ts

Fake `SupabaseClient` shape:
- `.from(table)` -> builder
- `.rpc(name, args)` -> look up `RPC_HANDLERS[name]`, else throw `unmocked rpc: name`
- `.auth.getUser()` -> `{ data: { user: null } }` (anon-first demo), `.auth.getSession()` similar
- `.storage`, `.channel`, `.functions` -> Proxy that throws `unmocked supabase surface: X` on any access

## Steps

1. Write `docs/features/demo-mode/architecture.md` first (design pillars, boundary table, module map, the two guarantees, one Mermaid diagram of request flow in demo mode). Keep it short per doc SOP.
2. Build store.ts, then queryBuilder.ts, then client.ts, in that order, writing tests alongside (TDD is already the ops-runner norm, apply it here).
3. Registry file exists but empty; the coverage test comes in Phase 2.

## Verification gate

- `npx jest mocks/demo` green. Minimum test list:
  - seed/reset round trip, globalThis reuse across two imports
  - eq/neq/in/ilike/or filtering, order + range + limit combined
  - `select("id, name")` column projection, `*` passthrough
  - one-level embed via relations map, throw on two-level
  - count exact with head:true returns count and no rows
  - single() error code on empty, maybeSingle() null
  - insert fills id/created_at, update/delete respect filters
  - unknown method throws, unknown rpc throws, warn-vs-strict table behavior
- `npx tsc --noEmit` clean.
- No app file modified in this phase (verify with git diff, only new files + the two docs).

## Out of scope here

Wiring, fixtures with real content, any RPC handler logic.
