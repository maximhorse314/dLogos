import { notFound } from "next/navigation";
import type { Metadata, Viewport } from "next";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";
import { ViewerHoles } from "@/app/_shared/lib/viewer/slots";
import { resolveNomineeSlug } from "./_lib/loaders";
import { startPageReads } from "./_lib/firstWave";
import { loadNominationEntityModel } from "./_lib/pageModel";
import { nominationMetadata } from "./_lib/metadata";
import { nominationViewerHoles } from "./_lib/viewerHoles";
import { NominationBody } from "./_components/NominationBody";

/**
 * NOMINATION PAGE — App Router, frame first (docs/routes/nomination.md, docs/playbooks/page.md).
 *
 * - The default export is synchronous and renders the static frame (`NominationBody`): the grid,
 *   the section nav with its back link, the banner, hero, rail and section slots. Nothing is
 *   awaited above a boundary, and there is no page-wide fallback: each region is its own
 *   `<Suspense>` with a skeleton of its final size, and awaits `params` inside it.
 * - Entity and content regions render from cached reads only, so once a URL is saved they are in
 *   its HTML; live regions (counts, the vote card, supporters, the banner, the Hub) are holes.
 * - The viewer's own state (voted, invite code, star, bolt, the Hub, the click host) is in viewer
 *   holes (`ViewerSlot`): each reads the session on the server inside its own `<Suspense>` and
 *   streams the visitor's version in this response, behind a fallback that is the same for
 *   everyone, so a signed-in visitor never sees the signed-out version first.
 * - `generateMetadata` runs the cheap gate and calls `notFound()` for a missing pair or a hidden
 *   page: a real 404 for HTML-limited bots, 200 + noindex for browsers (the hero region 404s too).
 *   An admin or the show's manager opens a hidden page through the preview in `not-found.tsx`.
 * - Three eager client leaves plus one delegated click listener; writes are Server Actions.
 */

/** The Pages route's `theme-color`; Next merges viewport per key, so the root's other fields stay. */
export const viewport: Viewport = { themeColor: "#826bff" };

type RouteProps = {
  params: Promise<{ slug: string; xHandle: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/**
 * The head, at parity with the Pages route (`_lib/metadata.ts`).
 *
 * It awaits only what its fields use (page.md §10): the entity model (`core` alone: title,
 * description, canonical, robots; the 404) and then, beside each other, the `sections` read
 * (keywords, `article:tag`s, freshness; degrades to `null`) and the og:image chain (`core` + the page
 * facts read in the same entity statement). Never the page model (its pledge cause and saving
 * switch state nothing here) and never the viewer. Browsers get it
 * streamed (Next's metadata outlet is its own boundary after the body, so it holds no region);
 * HTML-limited bots wait for it (docs/playbooks/page.md §10).
 *
 * `missing` (no `core`: an unknown slug or no nomination; or an unknown handle) is `notFound()`: HTML-limited bots wait for
 * metadata, so theirs is a real 404 (docs/playbooks/page.md §10). A hidden page is a 404 here for
 * everyone.
 *
 * `searchParams` is read for one tag: the og:image is the share image `?t=` names, else the page's
 * (`resolveOgImage`, one chain for every page), so a shared card's link previews that card. Never the
 * session (`serverSessionExceptions.ts`; detail pages are not prefetched).
 */
export async function generateMetadata(props: RouteProps): Promise<Metadata> {
  // The request reads come first: in demo mode a read can resume inside another render's `after()`.
  const [{ slug, xHandle: segment }, { t }] = await Promise.all([props.params, props.searchParams]);
  const nomineeSlug = await resolveNomineeSlug(slug, segment);
  if (!nomineeSlug) notFound();
  // Every page read starts now, keyed by the slugs (one wave; `_lib/firstWave.ts`); `core` decides the 404.
  startPageReads(slug, nomineeSlug);
  const result = await loadNominationEntityModel(slug, segment);
  if (result.kind === "missing" || result.model.hidden) notFound();
  const { core, data } = result.model;
  return nominationMetadata({ core, sections: data.sections().catch(() => null), t, ogPage: data.ogPage() });
}

/** The route's App Shell is static: its prefetch is the build's segments, keyed by the target alone and
 *  served from the CDN for every source page and device (a session read in a viewer hole would make it
 *  a runtime shell, keyed per source page and device: docs/playbooks/caching.md §7, "One shell kind"). */
export const ensureStatic = "shell";

/** The most-voted pair, picked and prerendered at build, turns on the saved page for every other
 *  URL after its first visit (`SAVED_PAGES`, docs/playbooks/caching.md §4). */
export async function generateStaticParams() {
  return SAVED_PAGES.nomination.params();
}

export default function NominationPage({ params, searchParams }: RouteProps) {
  const live = { params, searchParams };
  return (
    <ViewerHoles render={nominationViewerHoles(live)}>
      <NominationBody live={live} />
    </ViewerHoles>
  );
}
