// App-facing demo client for the backendAuthService seam. Seeds the global
// store exactly once per process: authored fixtures plus known-empty tables
// from OUT_OF_DEMO_SCOPE (dead/deliberately-dataless tables that should serve
// [] silently instead of warning).
//
// Auth nuance the seam relies on: RLS does not exist in demo, so the anon,
// token and service-role factories can all share this one client - the
// difference between them in prod is row visibility, which the fake does not
// model.
import { getDemoStore } from "./store";
import { createDemoSupabaseClient, DemoSupabaseClient } from "./supabase/client";
import { FIXTURES } from "./fixtures";
import { OUT_OF_DEMO_SCOPE } from "./OUT_OF_DEMO_SCOPE";

export function getSeededDemoClient(): DemoSupabaseClient {
  const store = getDemoStore();
  if (!store.isSeeded()) {
    const knownEmpty = Object.fromEntries(
      Object.keys(OUT_OF_DEMO_SCOPE.tables).map((t) => [t, []]),
    );
    // FIXTURES second so a fixture file can override a known-empty entry.
    store.seed({ ...knownEmpty, ...FIXTURES });
  }
  // Inside the Next server every write is copied into PGlite, the Drizzle services' database
  // (`db/demo.ts`): a profile a sign-in creates here is there for the vote the action writes.
  if (process.env.NEXT_RUNTIME) {
    store.setWriteMirror(async (table, rows, deleted) => (await import("@/db/demo")).mirrorDemoWrite(table, rows, deleted));
  }
  return createDemoSupabaseClient({ store });
}
