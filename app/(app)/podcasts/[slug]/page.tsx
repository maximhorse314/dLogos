import { Suspense } from "react";
import { ViewerHoles } from "@/app/_shared/lib/viewer/slots";
import { podcastViewerHoles } from "./_lib/viewerHoles";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PageEffects } from "@/app/_shared/islands/PageEffects";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";
import { HexagonGradientDefs } from "@/app/_shared/primitives/avatars";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { SectionFailed } from "@/app/_shared/primitives/SectionSkeleton";
import { SectionNavFrame } from "@/app/_shared/sections/sectionNav/SectionNav";
import { loadOgPage, loadPodcast, seoVariantOf } from "./_lib/loaders";
import { startPageReads } from "./_lib/firstWave";
import { loadOgImage } from "@/app/_shared/share/ogImage";
import { SITE_URL } from "@/lib/seo";
import { podcastMetadata } from "./_lib/metadata";
import { PODCAST_SECTION_ALIASES } from "./_lib/pageModel";
import { PodcastSectionListSkeleton } from "./_lib/sectionRegistry";
import { ClaimBanner } from "./_components/ClaimBanner";
import { HeroSkeleton, NavBodySkeleton } from "./_components/skeletons";
import {
  ActionHostRegion,
  HeadRegion,
  HeroRegion,
  NavRegion,
  SectionsRegion,
  SideEffectsRegion,
  SkeletonFitContentRegion,
  SkeletonFitEntityRegion,
  WelcomeRegion,
} from "./_components/regions";

/**
 * PODCAST PAGE — App Router, frame first (docs/routes/podcast.md, docs/playbooks/page.md).
 *
 * - The default export is synchronous and renders the static frame: the claim band, the section
 *   nav's bar and back link, the hero's anchor and the main column. Nothing is awaited above a
 *   boundary, and there is no page-wide fallback: each region is its own `<Suspense>` with a
 *   skeleton of its final size, and awaits `params` inside it (`_components/regions.tsx`).
 * - Entity and content regions render from cached reads only, so once a URL is saved they are in
 *   its HTML; live and viewer parts (counts, the live band, the star, Vote / Voted, hearts, the
 *   welcome) are holes. Viewer holes read the session on the server (`ViewerSlot`), each behind a
 *   fallback that is the same for everyone, so a signed-in visitor never sees the signed-out version.
 * - `generateMetadata` starts the page's one wave (`startPageReads`), awaits the entity statement (the
 *   gate and the og chain's page facts, entity tier) and calls `notFound()` for a missing podcast: a
 *   real 404 for HTML-limited bots, 200 + noindex for browsers (the hero region 404s too). A failed
 *   gate decides nothing; the bundle does.
 */

type RouteProps = { params: Promise<{ slug: string }> };

export async function generateMetadata(props: RouteProps): Promise<Metadata> {
  const { slug } = await props.params;
  // The whole wave starts here too: an HTML-limited bot's render begins with the metadata.
  startPageReads(slug);
  const podcast = await loadPodcast(slug);
  // HTML-limited bots wait for metadata, so this is a real 404 for them (docs/playbooks/page.md §10).
  if (!podcast) notFound();
  // The og chain's page facts come from the entity statement (the gate's), so the chain reads no row.
  const shareImage = await loadOgImage(
    { page: "podcast", ids: { podcast: podcast.slug } },
    { seoDefault: seoVariantOf(podcast), fallbacks: [podcast.seo_image_url, podcast.image_url, `${SITE_URL}/logo_meta.jpg`] },
    loadOgPage(slug),
  );
  return podcastMetadata(podcast, shareImage.url);
}

/** The route's App Shell is static: its prefetch is the build's segments, keyed by the target alone and
 *  served from the CDN for every source page and device (a session read in a viewer hole would make it
 *  a runtime shell, keyed per source page and device: docs/playbooks/caching.md §7, "One shell kind"). */
export const ensureStatic = "shell";

/** The most-voted show, picked and prerendered at build, turns on saved pages for every other
 *  slug (`SAVED_PAGES`, docs/playbooks/caching.md §4). */
export async function generateStaticParams() {
  return SAVED_PAGES.podcast.params();
}

export default function PodcastPage({ params }: RouteProps) {
  return (
    <div data-podcast-page className="min-h-screen overflow-x-clip bg-white dark:bg-[#0e0b16] text-gray-900 dark:text-white">
      {/* The viewer's own state (star, Voted, hearts, saves, welcome, the click host): viewer holes
          that read the session on the server and stream in this response. */}
      <ViewerHoles render={podcastViewerHoles(params.then((p) => p.slug))}>
        <HexagonGradientDefs />
        <PageEffects aliases={PODCAST_SECTION_ALIASES} />
        {/* No output, so nothing to hold: JSON-LD, the click host, the side effects, the welcome. */}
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
        <Suspense>
          <WelcomeRegion params={params} />
        </Suspense>
        {/* A <style> that fits the static skeletons to the show (no box of its own): its layout and
            hero (entity), then what its sections hold (content). */}
        <Suspense>
          <SkeletonFitEntityRegion params={params} />
        </Suspense>
        <Suspense>
          <SkeletonFitContentRegion params={params} />
        </Suspense>

        <ClaimBanner />
        <SectionNavFrame backHref="/podcasts" backLabel="Back to Podcasts">
          <Suspense fallback={<NavBodySkeleton />}>
            <NavRegion params={params} />
          </Suspense>
        </SectionNavFrame>

        <main>
          <section id="hero" data-section-ref-key="hero">
            <SectionErrorBoundary sectionId="hero" fallback={<SectionFailed title="This podcast" />}>
              <Suspense fallback={<HeroSkeleton />}>
                <HeroRegion params={params} />
              </Suspense>
            </SectionErrorBoundary>
          </section>
          <SectionErrorBoundary sectionId="sections" fallback={<SectionFailed />}>
            <Suspense fallback={<PodcastSectionListSkeleton />}>
              <SectionsRegion params={params} />
            </Suspense>
          </SectionErrorBoundary>
        </main>
      </ViewerHoles>
    </div>
  );
}
