import { Suspense } from "react";
import { ViewerHoles } from "@/app/_shared/lib/viewer/slots";
import { episodeViewerHoles } from "./_lib/viewerHoles";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { parseTimeParam } from "@/lib/episodes/time";
import { PageEffects } from "@/app/_shared/islands/PageEffects";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";
import { HexagonGradientDefs } from "@/app/_shared/primitives/avatars";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { SectionFailed } from "@/app/_shared/primitives/SectionSkeleton";
import { episodeMetadata, unavailableMetadata } from "./_lib/metadata";
import { decodeSegment, loadEpisodePage } from "./_lib/pageModel";
import { EpisodeSectionColumnSkeleton } from "./_lib/sectionRegistry";
import { HeroSkeleton, NavSkeleton, RailSkeleton } from "./_components/skeletons";
import {
  ActionHostRegion,
  HeadRegion,
  HeroRegion,
  NavRegion,
  RailRegion,
  SectionsRegion,
  SideEffectsRegion,
  SkeletonFitContentRegion,
  SkeletonFitEntityRegion,
} from "./_components/regions";

/**
 * EPISODE PAGE — App Router, frame first (docs/routes/episode.md, docs/playbooks/page.md).
 *
 * - The default export is synchronous and renders the static frame: the page's column, `<main>`,
 *   the hero's anchor and the grid. Nothing is awaited above a boundary, and there is no page-wide
 *   fallback: each region (nav, hero, sections, rail) is its own `<Suspense>` with a skeleton of
 *   its final size, and awaits `params` inside it (`_components/regions.tsx`).
 * - Every region renders from cached reads only, so once a URL is saved it is in its HTML; the
 *   counts, the rating chip, the viewer's saves, rating, sign-in state, thread and hearts are
 *   holes. `?t=`, `?play=1` and `?description=1` are applied in the browser.
 * - `generateMetadata` runs the gate (cached in the entity tier) and calls `notFound()` for a
 *   missing episode: a real 404 for HTML-limited bots, 200 + noindex for browsers (the hero
 *   region 404s too). A failed gate is never a 404: the head is the site's, the hero says it could
 *   not load, and the failure is never saved in a page (`nullOnFailure`).
 * - Every read starts in the request's first wave, keyed by the two slugs (`_lib/firstWave.ts`).
 */

type RouteProps = { params: Promise<{ slug: string; episodeSlug: string }> };
type MetadataProps = RouteProps & { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params, searchParams }: MetadataProps): Promise<Metadata> {
  const [{ slug, episodeSlug }, query] = await Promise.all([params, searchParams]);
  // Starts the request's first wave too (`firstWave.ts`): metadata may run before any region.
  const page = await loadEpisodePage(decodeSegment(slug), decodeSegment(episodeSlug));
  // HTML-limited bots wait for metadata, so this is a real 404 for them (docs/playbooks/page.md §10).
  if (page.kind === "missing") notFound();
  // A gate that could not run is never a 404 (logged in the loader; the page is not saved).
  if (page.kind === "unavailable") return unavailableMetadata(decodeSegment(slug), decodeSegment(episodeSlug));
  // A shared moment (`?t=`) previews as that moment: its title and the moment card.
  const t = Array.isArray(query.t) ? query.t[0] : query.t;
  return episodeMetadata(page.model.podcast, page.model.episode, parseTimeParam(t));
}

/** The route's App Shell is static: its prefetch is the build's segments, keyed by the target alone and
 *  served from the CDN for every source page and device (a session read in a viewer hole would make it
 *  a runtime shell, keyed per source page and device: docs/playbooks/caching.md §7, "One shell kind"). */
export const ensureStatic = "shell";

/** One real pair prerendered at build turns on saved pages for every other episode
 *  (`SAVED_PAGES`, docs/playbooks/caching.md §4). */
export async function generateStaticParams() {
  return SAVED_PAGES.episode.params();
}

export default function EpisodePage({ params }: RouteProps) {
  return (
    <div data-episode-page className="min-h-screen overflow-x-clip bg-white dark:bg-[#0e0b16] text-gray-900 dark:text-white">
      {/* The viewer's own state (star, saves, rating, Ask, thread, hearts): viewer holes that read
          the session on the server and stream in this response. */}
      <ViewerHoles render={episodeViewerHoles(params.then((p) => ({ slug: decodeSegment(p.slug), episodeSlug: decodeSegment(p.episodeSlug) })))}>
        <HexagonGradientDefs />
        <PageEffects />
        {/* No output, so nothing to hold: JSON-LD, the click host, the side effects. */}
        <SectionErrorBoundary sectionId="head" fallback={null}>
          <Suspense>
            <HeadRegion params={params} />
          </Suspense>
        </SectionErrorBoundary>
        <Suspense>
          <ActionHostRegion params={params} />
        </Suspense>
        <Suspense>
          <SideEffectsRegion params={params} />
        </Suspense>
        {/* A <style> that fits the static skeletons to the episode (no box of its own): its hero and
            transcript sections (entity), then what its sections hold (content). */}
        <Suspense>
          <SkeletonFitEntityRegion params={params} />
        </Suspense>
        <Suspense>
          <SkeletonFitContentRegion params={params} />
        </Suspense>

        <Suspense fallback={<NavSkeleton />}>
          <NavRegion params={params} />
        </Suspense>
        <main>
          <section id="overview" data-section-ref-key="overview">
            <SectionErrorBoundary sectionId="hero" fallback={<SectionFailed title="This episode" />}>
              <Suspense fallback={<HeroSkeleton />}>
                <HeroRegion params={params} />
              </Suspense>
            </SectionErrorBoundary>
          </section>
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pb-16 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-y-4 lg:gap-12 pt-6 lg:pt-10">
            <SectionErrorBoundary sectionId="sections" fallback={<SectionFailed />}>
              <Suspense fallback={<EpisodeSectionColumnSkeleton />}>
                <SectionsRegion params={params} />
              </Suspense>
            </SectionErrorBoundary>
            <Suspense fallback={<RailSkeleton />}>
              <RailRegion params={params} />
            </Suspense>
          </div>
        </main>
      </ViewerHoles>
    </div>
  );
}
