// Demo-mode flags. Read at call time (not module init) so tests can flip env
// vars per-case. This file must import nothing: it sits at the bottom of the
// mocks/demo dependency graph (flags <- store <- queryBuilder <- client <- index)
// to keep the graph cycle-free.

/**
 * The app runs against the in-memory fake backend instead of real Supabase.
 * Checks BOTH the server-only `DEMO_MODE` and the browser-inlined
 * `NEXT_PUBLIC_DEMO_MODE`: the server seam (backendAuthService) sees the former,
 * and the browser-auth seam (frontendAuthService) needs the latter because
 * Next only exposes `NEXT_PUBLIC_*` to client bundles. Set both in demo.
 */
export function isDemoMode(): boolean {
  return process.env.DEMO_MODE === "1" || process.env.NEXT_PUBLIC_DEMO_MODE === "1";
}

/**
 * Strict demo: un-fixtured table access throws instead of warn+empty.
 * Agents and CI run strict; humans demoing run loose so a missing fixture
 * degrades to an empty section instead of a crash.
 */
export function isDemoStrict(): boolean {
  return process.env.DEMO_STRICT === "1";
}
