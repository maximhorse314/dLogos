// Demo-mode entry point. The phase-2 seam (services/backendAuthService.ts)
// imports from here; everything else in mocks/demo is internal.
export { isDemoMode, isDemoStrict } from "./flags";
export { DemoStore, getDemoStore } from "./store";
export type { Row, FixtureSet } from "./store";
export { createDemoSupabaseClient } from "./supabase/client";
export type { DemoSupabaseClient } from "./supabase/client";
