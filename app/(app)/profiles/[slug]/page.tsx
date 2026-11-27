import { Suspense } from "react";
import { ViewerHoles, ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { profileViewerHoles } from "./_lib/viewerHoles";
import { requestedView } from "./_lib/liveModel";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PageEffects } from "@/app/_shared/islands/PageEffects";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";
import type { SearchParams } from "@/app/_shared/lib/urlState";
import { HexagonGradientDefs } from "@/app/_shared/primitives/avatars";
import { SectionErrorBoundary } from "@/app/_shared/boundaries/SectionErrorBoundary";
import { SectionFailed } from "@/app/_shared/primitives/SectionSkeleton";
import { seoVariantOf } from "./_lib/loaders";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { loadOgImage } from "@/app/_shared/share/ogImage";
import { SITE_URL } from "@/lib/seo";
import { renderableImage } from "@/lib/images/renderable";

const LOGO = `${SITE_URL}/logo_meta.jpg`;
const avatar = (url: string | null | undefined) => renderableImage(url, "person");
import { decodeSegment, redirectLegacySegment } from "./_lib/legacyAddress";
import { profileMetadata } from "./_lib/metadata";
import { PROFILE_SECTION_ALIASES, loadProfilePageModel } from "./_lib/pageModel";
import { BodySkeleton } from "./_lib/sectionRegistry";
import { HeroSkeleton, NavSkeleton } from "./_components/skeletons";
import {
  ActionHostRegion,
  BodyRegion,
  ForcedViewRegion,
  HeadRegion,
  HeroRegion,
  NavRegion,
  OwnerRegion,
  PROFILE_FRAME,
  PROFILE_MAIN,
  SideEffectsRegion,
  SkeletonFitContentRegion,
  SkeletonFitEntityRegion,
  ViewerFitLanded,
  WelcomeRegion,
} from "./_components/regions";

/**
 * PROFILE PAGE — App Router, frame first (docs/routes/profile.md, docs/playbooks/page.md).
 * Addressed by the profile's SLUG: `/profiles/<slug>`; a username or handle 308s to it.
 *
 * - The default export is synchronous and renders the static frame: the page's flex column and
 *   `<main>`. Nothing is awaited above a boundary, and there is no page-wide fallback: each region
 *   (nav, hero, body) is its own `<Suspense>` with a skeleton of its final size, and awaits
 *   `params` inside it (`_components/regions.tsx`).
 * - One page, two views. The regions render the default view (`page_config.view_override`, else
 *   `node_type`) from cached reads, so it is in the saved page; a `?v=` naming the other view is a
 *   hole that renders that view and hides the default one. Counts, stars, the owner's controls
 *   and the click host are holes.
 * - An address no profile has is a real 404 from `proxy.ts` before this page runs. Past it (a
 *   failed lookup, a new profile), `generateMetadata` and the hero call `notFound()`: a real 404
 *   for HTML-limited bots, 200 + noindex for browsers. A failed gate read is never a 404 and never
 *   the error page: each region's error boundary renders its failed state, the head a plain one.
 * - Every read starts in the request's first wave, keyed by the slug (`_lib/firstWave.ts`); each
 *   region awaits only the statement it renders (docs/routes/profile.md, "Reveal order").
 */

type RouteProps = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParams>;
};

/** The head describes the default view, the one the canonical URL renders; it reads only cached
 *  data, so it is in the saved page's `<head>`. It awaits the entity statement (the 404, the names,
 *  the og:image facts) and the board statement for its totals and first five shows, which degrade to
 *  none (docs/playbooks/page.md §10). A failed gate is a plain head, never a 404. */
export async function generateMetadata(props: RouteProps): Promise<Metadata> {
  const slug = decodeSegment((await props.params).slug);
  let model: Awaited<ReturnType<typeof loadProfilePageModel>>;
  try {
    model = await loadProfilePageModel(slug);
  } catch (error) {
    rethrowNextErrors(error);
    return UNAVAILABLE_METADATA;
  }
  if (!model) {
    await redirectLegacySegment(slug, props.searchParams);
    // HTML-limited bots wait for metadata, so this is a real 404 for them (docs/playbooks/page.md §10).
    notFound();
  }
  const { profile } = model;
  const speaker = model.view === "speaker";
  const [image, board] = await Promise.all([
    // The speaker card is drawn for the speaker view only (SideEffectsRegion); a fan's og:image is
    // their photo or the site card, never a card that does not exist. The chain's page facts ride in
    // the board statement, which the head awaits for its totals anyway.
    speaker
      ? loadOgImage(
          { page: "speaker", ids: { person: model.identifier } },
          { seoDefault: seoVariantOf(profile), fallbacks: [avatar(profile.image_url), LOGO] },
          model.data.ogFacts(model.boardCount),
        ).then((og) => og.url)
      : (avatar(profile.image_url) ?? LOGO),
    // The board statement degrades to an empty board on failure: no totals, no shows, never a failed head.
    speaker ? Promise.all([model.data.statsCached(model.boardCount), model.data.ranking(model.boardCount)]) : null,
  ]);
  const [stats, nominations] = board ? [board[0], board[1].nominations] : [null, []];
  return profileMetadata({
    view: model.view,
    name: model.displayName,
    bio: profile.bio,
    firstName: profile.first_name,
    lastName: profile.last_name,
    xHandle: model.xHandle,
    canonicalUrl: model.canonicalUrl,
    image,
    totals: stats ? { podcasts: stats.active_nominations, votes: stats.total_signatures } : null,
    topPodcasts: nominations.slice(0, 5).flatMap((n) => (n.podcast?.name ? [n.podcast.name] : [])),
  });
}

/** The head while the profile's read failed: the site's name, not indexed (a later visit reads it again). */
const UNAVAILABLE_METADATA: Metadata = { title: "Profile | dLogos", robots: { index: false, follow: true } };

/** The route's App Shell is static: its prefetch is the build's segments, keyed by the target alone and
 *  served from the CDN for every source page and device (a session read in a viewer hole would make it
 *  a runtime shell, keyed per source page and device: docs/playbooks/caching.md §7, "One shell kind"). */
export const ensureStatic = "shell";

/** The most-voted nominee, picked and prerendered at build, turns on saved pages for every other
 *  slug (`SAVED_PAGES`, docs/playbooks/caching.md §4). */
export async function generateStaticParams() {
  return SAVED_PAGES.profile.params();
}

/** The decoded slug and the `?v=` view, for the viewer holes. */
async function viewerRoute({ params, searchParams }: RouteProps) {
  const [{ slug }, view] = await Promise.all([params, requestedView(searchParams)]);
  return { slug: decodeSegment(slug), view };
}

export default function ProfilePage({ params, searchParams }: RouteProps) {
  const route = { params, searchParams };
  return (
    <div className={PROFILE_FRAME} data-profile-page="">
      {/* The viewer's own state (stars, the owner's controls, Vote / Shape / Rally, the welcome, the
          click host): viewer holes that read the session on the server and stream in this response. */}
      <ViewerHoles render={profileViewerHoles(viewerRoute(route))}>
        <HexagonGradientDefs />
        <PageEffects aliases={PROFILE_SECTION_ALIASES} />
        {/* No output on almost every page, so nothing to hold: JSON-LD, the click host, the side
            effects, the welcome, and the forced view (only a `?v=` naming the other view). */}
        <SectionErrorBoundary sectionId="head" fallback={null}>
          <Suspense>
            <HeadRegion params={params} />
          </Suspense>
        </SectionErrorBoundary>
        {/* A failed gate read is no error page: each region's boundary renders its failed state
            (these render nothing then). */}
        <SectionErrorBoundary sectionId="effects" fallback={null}>
          <Suspense>
            <ActionHostRegion {...route} />
          </Suspense>
          <Suspense>
            <SideEffectsRegion {...route} />
          </Suspense>
          <Suspense>
            <WelcomeRegion {...route} />
          </Suspense>
          <Suspense>
            <ForcedViewRegion {...route} />
          </Suspense>
          {/* A <style> that fits the static skeletons to the profile (no box of its own): its view,
              section order and hero lines (entity), then what its sections and lists hold (content). */}
          <Suspense>
            <SkeletonFitEntityRegion params={params} />
          </Suspense>
          <Suspense>
            <SkeletonFitContentRegion params={params} />
          </Suspense>
          {/* The per-viewer fit (a <style>, no box): shows the parts a signed-in visitor's own version
              may resize, and sizes the owner's on their own fan page. */}
          <ViewerSlot id="fit" pending="none">
            <ViewerFitLanded />
          </ViewerSlot>
        </SectionErrorBoundary>

        <SectionErrorBoundary sectionId="nav" fallback={null}>
          <Suspense fallback={<NavSkeleton />}>
            <NavRegion params={params} />
          </Suspense>
        </SectionErrorBoundary>
        <main className={PROFILE_MAIN}>
          <SectionErrorBoundary sectionId="hero" fallback={<SectionFailed title="This profile" />}>
            <Suspense fallback={<HeroSkeleton />}>
              <HeroRegion {...route} />
            </Suspense>
          </SectionErrorBoundary>
          <SectionErrorBoundary sectionId="sections" fallback={<SectionFailed />}>
            <Suspense fallback={<BodySkeleton />}>
              <BodyRegion params={params} />
            </Suspense>
          </SectionErrorBoundary>
          {/* The owner's own controls (no output for anyone else). */}
          <SectionErrorBoundary sectionId="owner" fallback={null}>
            <Suspense>
              <OwnerRegion {...route} />
            </Suspense>
          </SectionErrorBoundary>
        </main>
      </ViewerHoles>
    </div>
  );
}
