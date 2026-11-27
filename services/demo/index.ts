import type { Db } from "@/db/client";
import { AppError } from "@/lib/errors";
import { isDemoMode } from "@/mocks/demo/flags";

/**
 * DEMO MODE'S "NEW GAME" (docs/features/demo-mode): the in-memory store and the PGlite database back
 * to the fixture baseline, between full-flow runs. `not_found` outside demo mode, so the reset does
 * not exist in a real deployment. The demo modules load on demand: nothing outside demo mode pays
 * for them.
 */
export async function resetDemoData(_db: Db): Promise<{ reset: true }> {
  if (!isDemoMode()) throw new AppError("not_found");
  const [{ getSeededDemoClient }, { getDemoStore }, { resetDemoDb }] = await Promise.all([
    import("@/mocks/demo/appClient"),
    import("@/mocks/demo/store"),
    import("@/db/demo"),
  ]);
  // Fixtures loaded first: covers a reset that is the very first request after boot.
  getSeededDemoClient();
  getDemoStore().reset();
  // The Drizzle services' PGlite is rebuilt from the same fixtures before this answers.
  await resetDemoDb();
  return { reset: true };
}
