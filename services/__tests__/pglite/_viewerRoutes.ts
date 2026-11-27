// The per-viewer account pages rendered for the waves and reveal tests (`viewerWaves.pglite.ts`,
// `viewerReveal.pglite.ts`): each route's real server render (`_render.ts`) with the root and app layouts and
// `generateMetadata`, an uncached first visit over the live client against the demo database on the wire
// (`_wire.ts`), signed out or as a demo fan with a pledge (the identity cookie).
import assert from "node:assert/strict";
import { createElement } from "react";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
import { getDemoDb } from "@/db/demo";
import { getDb } from "@/db/client";
import { FIXTURES } from "@/mocks/demo/fixtures";
import { identityToken } from "@/utils/serverIdentity";
import { serveOverTcp, traceCallers, type ServedPglite, type WaveReport } from "./_wire";
import { asRoot, installServerRender, renderPath, renderRequest, type RenderOutcome } from "./_render";

type Row = Record<string, any>;
type Module = { default: (props: any) => any; generateMetadata?: (props: any) => Promise<unknown> };

export const VIEWER_ROUTES = ["/notifications", "/pledges", "/pledges/[id]/complete", "/pledges/[id]/update-card", "/profiles/[slug]/edit"] as const;
export type ViewerRoute = (typeof VIEWER_ROUTES)[number];

export interface ViewerRoutes {
  served: ServedPglite;
  callerOf: (sql: string) => string | null;
  /** One uncached first visit of `route`, signed in as the demo fan or signed out. */
  visit: (route: ViewerRoute, signedIn: boolean) => Promise<{ result: RenderOutcome } & WaveReport>;
  close: () => Promise<void>;
}

/** Serves the demo database with `latencyMs` per round trip, installs the render hooks and warms each route once. */
export async function setupViewerRoutes(latencyMs: number): Promise<ViewerRoutes> {
  const demo = await getDemoDb();
  const served = await serveOverTcp((demo as unknown as { $client: PGlite }).$client, { latencyMs });
  delete process.env.DEMO_MODE;
  delete process.env.NEXT_PUBLIC_DEMO_MODE;
  process.env.DATABASE_URL_POOLER = served.url;
  process.env.DLOGOS_USER_COOKIE_SECRET ??= "viewer-routes-test";
  const pool = ((await getDb()) as unknown as { $client: Pool & { options: { max: number } } }).$client;
  // A pool too large to queue: the waves are the code's own chain of awaits.
  pool.options.max = 50;
  const callerOf = traceCallers(pool, () => {
    const path = renderPath();
    return path.length ? [path[0], ...path.slice(Math.max(1, path.length - 2))].join(">") : null;
  });
  const fx = FIXTURES as Record<string, Row[]>;
  const pledge = fx.podcast_pledges.find((p) => p.backer_id && p.is_public)!;
  const fan = fx.profiles.find((p) => p.id === pledge.backer_id)!;
  assert.ok(fan?.email && fan.slug, "the demo backer has an address and a slug");
  const fanCookie = `dlogos_user=${encodeURIComponent(identityToken({ id: fan.id, email: fan.email, x_handle: null }))}`;

  installServerRender();
  // Loaded after the render hooks, so the routes see them.
  const root: Module = require("@/app/layout");
  const app: Module = require("@/app/(app)/layout");
  const searchParams = Promise.resolve({});
  const pages: Record<ViewerRoute, [Module, Record<string, unknown>]> = {
    "/notifications": [require("@/app/(app)/notifications/page"), { searchParams }],
    "/pledges": [require("@/app/(app)/pledges/page"), { searchParams }],
    "/pledges/[id]/complete": [require("@/app/(app)/pledges/[id]/complete/page"), { params: Promise.resolve({ id: pledge.id }), searchParams }],
    "/pledges/[id]/update-card": [require("@/app/(app)/pledges/[id]/update-card/page"), { params: Promise.resolve({ id: pledge.id }), searchParams }],
    "/profiles/[slug]/edit": [require("@/app/(app)/profiles/[slug]/edit/page"), { params: Promise.resolve({ slug: fan.slug }), searchParams }],
  };

  const visit = async (route: ViewerRoute, signedIn: boolean) => {
    const [page, props] = pages[route];
    const params = (props.params as Promise<unknown>) ?? Promise.resolve({});
    const tree = createElement(root.default, { params }, createElement(app.default, { params }, createElement(page.default, props)));
    const log = console.log;
    console.log = () => undefined; // the loaders' per-query timing lines
    try {
      return await served.record(() =>
        renderRequest({ cookie: signedIn ? fanCookie : "" }, () => [asRoot("generateMetadata", () => page.generateMetadata?.(props)), asRoot("page", () => tree)]),
      );
    } finally {
      console.log = log;
    }
  };
  // One unmeasured visit of each route: modules a render requires lazily compile here, not inside a measured wave.
  for (const route of VIEWER_ROUTES) await visit(route, true);
  const close = async () => {
    await ((await getDb()) as unknown as { $client: Pool }).$client.end();
    await served.close();
  };
  return { served, callerOf, visit, close };
}
