# Phase 2: The seam (flag, chokepoint swap, fail-closed stubs, coverage test)

Status: Done. Boot check observed: count route 200 from the store (0 rows, staging untouched), rpc routes return the instructive fail-closed envelope, ES disabled-warn fires. Known state: home page 500s because its gSSP calls get_podcast_nomination_votes and does not catch - that rpc is a scheduled phase-3 handler which fixes home for free; hacking home's gSSP here was rejected (phase 2 does not touch route files). ES guard implemented as disabled-not-throwing (reuses the service's designed ES-down degraded path + one warn) instead of the throw originally written below - callers already handle isAvailable() false gracefully, throwing would break pages that merely mount a search box. Also discovered: 7 createClient() call sites bypass the chokepoint (listed in OUT_OF_DEMO_SCOPE.knownChokepointBypasses) - off-journey today, convert to the factory if they fire during demo eyeballing.
Depends on: Phase 1 engine green.

## Goal

`DEMO_MODE=1 npm run dev` boots the app against the fake with zero real network. Every boundary either works (Supabase via the engine) or fails loudly and explicitly. The coverage test starts enforcing the discipline from this day on.

## Files

Modify:
- `services/backendAuthService.ts` - the one real cut. In `getBackendSupabaseClientSingleton` and `createBackendServiceRoleClient`, before `createClient(...)`: `if (isDemoMode()) return getDemoSupabaseClient()`. Both spots, same file. `getBackendSupabaseUser` needs no change, it goes through the client's `auth.getUser()` which the fake answers.
- `services/elasticsearchService.ts` - top-of-module guard: if demo mode, every exported fn throws `unmocked boundary: elasticsearch`. Three lines.
- `services/opsRunner/index.ts` (or its client) - same guard, `unmocked boundary: ops-runner`.

New:
- `mocks/demo/OUT_OF_DEMO_SCOPE.ts` - `{ rpcs: { name: reason }, boundaries: { name: reason }, tables: { name: reason } }`. Seeded this phase with EVERY `.rpc("X")` literal found in app code (about 34 distinct across pages/api/v2 plus the gSSP ones), each with reason "not yet in demo scope". Phases 3-6 move entries out of here into RPC_HANDLERS. The `tables` slot also handles prod-dead code paths: e.g. the nomination page still queries `reserved_profiles`, a table dropped in migration 20260610100016; register it with behavior "empty" to mimic prod instead of warning.
- `mocks/demo/__tests__/coverage.test.ts` - the linchpin:
  1. Glob app code (`pages/`, `services/`, `lib/`, `utils/`, `hooks/`, `components/`), excluding `node_modules`, `ops-runner/`, `worker/`, `supabase/functions/`, test files.
  2. Regex out every `.rpc("X")` literal.
  3. Assert every X is in `RPC_HANDLERS` or `OUT_OF_DEMO_SCOPE.rpcs`. Fail with a message that tells the author exactly what to do: "add a handler in mocks/demo/supabase/rpcs/ or register in OUT_OF_DEMO_SCOPE with a reason".
- `mocks/demo/fixtures/` - minimal boot fixtures (can be near-empty this phase; content lands in Phase 3).
- `.env.demo.example` - documented dummy values. Demo mode still needs `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` set to dummies (the browser auth client constructs from them at import; it makes no network call for an anon session since getSession only reads localStorage). `SUPABASE_JWT_SECRET` dummy for the custom-JWT code paths. Do NOT set `FORCE_PASSWORD_PROTECTION`.

## Guards and safety

- The demo client is only reachable behind `isDemoMode()`. The env var is never set on Vercel, so prod/preview cannot enter demo mode. State that in the arch doc; do not build additional belt-and-suspenders (NODE_ENV checks) unless review asks, keep it simple.
- Keep the import of `mocks/demo` inside the guard cheap and top-level (it is server-only code; bundle size is irrelevant there).

## Steps

1. Add flag helpers usage + swap in backendAuthService.ts.
2. Add the two fail-closed boundary guards (ES, ops-runner).
3. Build OUT_OF_DEMO_SCOPE by running the same scan the coverage test uses (write the scan util once, `mocks/demo/__tests__/scanRpcs.ts`, import it from the test).
4. Write coverage.test.ts.
5. Boot check.

## Verification gate

- `npm test` green including coverage test.
- `DEMO_MODE=1 npm run dev` (PowerShell: `$env:DEMO_MODE="1"; npm run dev`) boots. Home page loads without crashing. Pages will be visually empty (no fixtures yet), that is expected; what matters is which failures appear:
  - acceptable: `[demo] un-fixtured table` warns, `unmocked rpc` errors surfaced in the standard error envelope
  - unacceptable: any request that reaches a real host (verify: watch terminal for outbound errors, or set dummy supabase URL to an unroutable host so any real attempt fails visibly)
- Remove the flag, `npm run dev` behaves exactly as before (git diff of runtime behavior = the two guarded lines).
- `npx tsc --noEmit` and `npm run build` clean with the flag unset.

## Notes

- Do not touch `pages/api` route files in this phase. The seam is beneath them.
- The v1 legacy routes also flow through the same factories; they are covered for free and need no thought.
