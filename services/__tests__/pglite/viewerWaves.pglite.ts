// WAVES PER REQUEST on the per-viewer account pages (docs/routes/account-pages.md, "Data path"): each route's
// uncached first visit (`_viewerRoutes.ts`), signed out and signed in. The inbox, the dashboard and the
// pledge screens' pledge are read by Server Actions after hydration with the fan's Supabase token, one wave
// each (`viewerPages.pglite.ts`); a render reads the shell's site-wide statement, the pledges pages' `fit`
// viewer hole, and the settings card's viewer hole (the gate beside the owner's own profile).
// `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { formatWaves } from "./_wire";
import { setupViewerRoutes, VIEWER_ROUTES, type ViewerRoutes } from "./_viewerRoutes";

/**
 * The most waves each route's uncached first visit may take, by the code's awaits: ONE everywhere (the shell's
 * statement, the settings gate and the `fit` hole's reads all start at once). Before 2026-10-21 the `fit` hole
 * read the fan's pledges, then the selected one's row, then its ledger and timeline: /pledges 3 waves signed
 * in, the pledge screens 2 (measured with the base's code on this test).
 */
const MAX_WAVES = 1;

let routes: ViewerRoutes;
before(async () => {
  routes = await setupViewerRoutes(300);
});
after(async () => {
  await routes?.close();
});

for (const route of VIEWER_ROUTES) {
  for (const signedIn of [false, true]) {
    const who = signedIn ? "signed in" : "signed out";
    test(`${route}, ${who}: one wave`, async () => {
      const run = await routes.visit(route, signedIn);
      console.info(`[waves] ${route}, ${who}: ${formatWaves(run, { callerOf: routes.callerOf })}`);
      assert.deepEqual(
        run.result.errors.map((e) => `${e.component}: ${String((e.error as Error)?.message ?? e.error)}`),
        [],
      );
      assert.deepEqual(run.result.signals, [], `${route}, ${who}: no 404 or redirect`);
      assert.ok(run.waves <= MAX_WAVES, `${route}, ${who}: ${run.waves} waves, at most ${MAX_WAVES}`);
    });
  }
}
