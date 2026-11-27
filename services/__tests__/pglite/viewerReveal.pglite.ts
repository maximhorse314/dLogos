// REVEAL ORDER on the per-viewer account pages (page.md §2, §13): an uncached first visit (`_viewerRoutes.ts`,
// 300 ms per round trip), signed in. Each page's frame and skeletons are complete before any read answers (the
// shell paints without waiting for the viewer read); the pledges pages' and the inbox's `fit` holes complete when their own reads
// land, in one wave; the settings card's viewer hole when its gate and the owner's own profile land (one
// wave, read on the server in the page's own response since 2026-10-22). `npm run test:pglite`.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { setupViewerRoutes, type ViewerRoute, type ViewerRoutes } from "./_viewerRoutes";

const LATENCY_MS = 300;

let routes: ViewerRoutes;
before(async () => {
  routes = await setupViewerRoutes(LATENCY_MS);
});
after(async () => {
  await routes?.close();
});

/** The page's own component: what renders its frame. */
const PAGE: Record<ViewerRoute, string> = {
  "/notifications": "NotificationsPage",
  "/pledges": "PledgesPage",
  "/pledges/[id]/complete": "CompletePledgePage",
  "/pledges/[id]/update-card": "UpdatePledgeCardPage",
  "/profiles/[slug]/edit": "ProfileSettingsPage",
};

/** The region that awaits a read, and the SQL of the read it awaits. */
const REGION: Partial<Record<ViewerRoute, { component: string; read: RegExp }>> = {
  "/notifications": { component: "Hole", read: /from "notifications"/ },
  "/pledges": { component: "Hole", read: /"podcast_pledges"|"podcast_pledge_events"|"podcast_pledge_transactions"/ },
  "/pledges/[id]/complete": { component: "Hole", read: /"podcast_pledges"|"podcast_pledge_events"|"podcast_pledge_transactions"/ },
  "/pledges/[id]/update-card": { component: "Hole", read: /"podcast_pledges"|"podcast_pledge_events"|"podcast_pledge_transactions"/ },
  "/profiles/[slug]/edit": { component: "Hole", read: /from "profiles"/ },
};

for (const route of Object.keys(PAGE) as ViewerRoute[]) {
  test(`${route}: the frame before any read; each region on its own read`, async () => {
    const run = await routes.visit(route, true);
    const t0 = Math.min(...run.statements.map((s) => s.sentAt));
    const firstAnswer = Math.min(...run.statements.map((s) => s.doneAt));
    const page = run.result.timings.find((t) => t.component === PAGE[route]);
    assert.ok(page, `${route}: ${PAGE[route]} rendered`);
    console.info(`[reveal] ${route}: frame at ${(page.doneAt - t0).toFixed(0)} ms, first answer at ${(firstAnswer - t0).toFixed(0)} ms`);
    assert.ok(page.doneAt < firstAnswer, `${route}: the frame waits for no read`);
    const region = REGION[route];
    if (!region) return;
    const reads = run.statements.filter((s) => region.read.test(s.sql));
    assert.ok(reads.length > 0, `${route}: the region's read ran`);
    const landed = Math.max(...reads.map((s) => s.doneAt));
    const at = Math.max(...run.result.timings.filter((t) => t.component === region.component).map((t) => t.doneAt));
    console.info(`[reveal] ${route}: ${region.component} at ${(at - t0).toFixed(0)} ms, its reads landed at ${(landed - t0).toFixed(0)} ms`);
    assert.ok(at >= landed, `${route}: ${region.component} completes after its read`);
    assert.ok(at - landed < LATENCY_MS, `${route}: ${region.component} completes within a round trip of its read (no second wave)`);
  });
}
