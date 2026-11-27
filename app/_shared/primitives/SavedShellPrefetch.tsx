import { cacheLife } from "next/cache";
import { SAVED_PAGES, savedPagePath } from "../lib/savedPages";
import { nullOnFailure } from "../lib/nullOnFailure";
import { ROOT_SHELL_PREFETCH } from "../lib/rootShellPrefetch";
import { SHELL_PICKS } from "../lib/shellReads";
import { ShellPrefetch } from "./shellPrefetch";

type SavedRoute = keyof typeof SAVED_PAGES;

/**
 * THE ROOT LAYOUT'S SHELL PREFETCH: every `ROOT_SHELL_PREFETCH` entry, in its order, and nothing
 * else (docs/playbooks/caching.md §7). `ShellPrefetch` queues them one at a time, in the list's
 * order, from hydration. Every entry renders here without a boundary, so all of them join the queue
 * when the root hydrates. A saved entry prefetches its route's saved page
 * (`SavedShellPrefetch`); a static or flow entry its bare path, whose prefetch (the route tree and
 * the bare path's shell) is a CDN hit for everyone, and the router reuses that shell for every
 * `?…` link to it. Links to the flow steps still do not prefetch: a link's query string would make
 * its own runtime shell a render (`PAGE_CLASSES`, `routes.ts`).
 */
export function RootShellPrefetch() {
  return ROOT_SHELL_PREFETCH.map((entry, order) =>
    entry.kind === "saved" ? (
      <SavedShellPrefetch key={entry.route} route={entry.route} order={order} />
    ) : (
      <ShellPrefetch key={entry.href} href={entry.href} order={order} warm={entry.warm} />
    ),
  );
}

/**
 * GIVES THE ROUTER A DETAIL ROUTE'S APP SHELL BEFORE ITS FIRST TAP (docs/playbooks/caching.md §7).
 *
 * Detail links do not prefetch: a prefetch of an unsaved URL renders and saves that page, one
 * server render per link. The route's saved page (`SAVED_PAGES`, built at deploy) is on the CDN,
 * so prefetching it costs no render, and the router reuses the route's App Shell it brings for
 * every other URL of the route: the first tap to any of them shows the shell at once and the
 * sections stream in. One prefetch per route per visit, from hydration, for the routes
 * `ROOT_SHELL_PREFETCH` lists. Nothing when the build picked no page (the not-found sample).
 *
 * The path is handed over as a promise, not awaited here: the entry joins the queue in its place when
 * the root hydrates. Behind a Suspense boundary it joined only when that boundary hydrated, after the
 * page's own boundaries, so on most pages the nominate flow's entry went before the nomination's shell.
 */
function SavedShellPrefetch({ route, order }: { route: SavedRoute; order: number }) {
  return <ShellPrefetch href={savedPageHref(route)} order={order} />;
}

/**
 * The build's saved page for `route`, picked by the same query and rule as its `generateStaticParams`:
 * from the shell's one-statement bundle (`SHELL_PICKS`) for the routes it reads, else by the route's own pick.
 */
async function savedPageHref(route: SavedRoute): Promise<string | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure(
    "saved page",
    async () => {
      const entry = SAVED_PAGES[route];
      const shellPick = SHELL_PICKS[route as keyof typeof SHELL_PICKS];
      const params = shellPick ? await shellPick() : (await entry.params())[0];
      return params ? savedPagePath(entry.route, params) : null;
    },
    { page: "shell-prefetch", route },
  );
}
