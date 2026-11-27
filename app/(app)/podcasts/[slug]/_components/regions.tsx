import { Suspense } from "react";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { ShareImageGate } from "@/app/_shared/share/ShareImageGate";
import { seedMissingTaxonomy } from "@/app/_shared/lib/seedMissingTaxonomy";
import { submitSeedingEnsure } from "@/services/opsRunner";
import { refreshEpisodeCatalog } from "@/services/episodes";
import { callService } from "@/lib/services/callService";
import { PODCAST_EVENTS, nextPodcastEvent } from "@/constants/podcastEvents";
import { loadPodcastPageModel, type PodcastPageModel } from "../_lib/pageModel";
import { startLiveReads } from "../_lib/firstWave";
import { seoVariantOf } from "../_lib/loaders";
import { degradeTo } from "../_lib/timing";
import { LIST_SKELETON_IDS, PodcastSectionList, emptySections } from "../_lib/sectionRegistry";
import { SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { contentFitVars, entityFitVars, PODCAST_FIT_IDS, PODCAST_FIT_ROOT } from "../_lib/skeletonFit";
import { podcastFitContent } from "../_lib/fitContent";
import { PodcastNavBody } from "./SectionNav";
import { HeroSection } from "./hero/HeroSection";
import { PledgeSummaryLine } from "./hero/PledgeSummaryLine";
import { RaisingFor } from "./hero/RaisingFor";
import { PodcastJsonLd } from "./PodcastJsonLd";
import { PodcastWelcome } from "./PodcastWelcome";
import { SimilarPods } from "./SimilarPods";
import { ActionHost } from "./islands/ActionHost";
import { PanelWidget } from "./panel/PanelWidget";
import { PanelSkeleton, PledgeLineSkeleton } from "./skeletons";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";

/**
 * THE PAGE'S REGIONS. `page.tsx` is a static frame; each region below sits in its own
 * `<Suspense>` there, awaits the route's `params` INSIDE that boundary, and belongs to one tier:
 *
 * - **Cached** regions render from the request-free page model (`loadPodcastPageModel`: the slug
 *   and the cached gate), so once a URL is saved they are in its HTML.
 * - **Live** holes (counts, the live band, the event banner) read per request inside their own
 *   boundary (`liveModel.ts`); they are never saved.
 * - **Viewer** spots (the star, Vote / Voted, hearts, saves, the welcome) are `ViewerSlot`s holding
 *   the signed-out default; their holes read the session on the server and stream the viewer's
 *   version in the page's response (`_lib/viewerHoles.tsx`). The click host is one of them.
 */

type Params = Promise<{ slug: string }>;

async function pageModel(params: Params): Promise<PodcastPageModel | null> {
  const { slug } = await params;
  return loadPodcastPageModel(slug);
}

// ─── Cached regions ─────────────────────────────────────────────────────────

/** The hero, from the gate alone, and the pledge-summary line under it in its own boundary (it waits
 *  for the board statement's money, the hero does not). A missing podcast 404s here: 200 + noindex
 *  for a browser (an HTML-limited bot already got a real 404 from `generateMetadata`). */
export async function HeroRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) notFound();
  return (
    <>
      <div {...skeletonTarget("hero")}>
        <HeroSection model={model} />
      </div>
      <Suspense fallback={<PledgeLineSkeleton />}>
        <PledgeSummaryLine model={model} />
      </Suspense>
      <RaisingFor podcastSlug={model.podcast.slug} />
    </>
  );
}

/** The section nav's pills and buttons (the bar and back link are static). */
export async function NavRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  return model ? <PodcastNavBody model={model} /> : null;
}

/** The show's event banner, every registry section in the page's own order, then "You Might
 *  Also Like". */
export async function SectionsRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) return null;
  return (
    <>
      <PanelSlot model={model} />
      <PodcastSectionList model={model} />
      <SimilarPods model={model} />
    </>
  );
}

/** The show's skeleton fit, entity half: its section order, what its layout hides and its hero's
 *  variable lines, as CSS variables on the page root (`_lib/skeletonFit.ts` over the shared
 *  `app/_shared/lib/skeletonFit.ts`). Under 500 B, so the saved page carries it inline and the
 *  static skeletons fit the show from the first paint. */
export async function SkeletonFitEntityRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) return null;
  const vars = entityFitVars(model, LIST_SKELETON_IDS);
  if (PODCAST_EVENTS.some((event) => event.podcastSlugs.includes(model.podcast.slug))) vars["--sk-d-panel"] = "block";
  return <SkeletonFitStyle root={PODCAST_FIT_ROOT} id={PODCAST_FIT_IDS.entity} vars={vars} />;
}

/** The skeleton fit, content half: the sections with nothing to render, the pledge line, and the
 *  heights of the board, the Featured Episode and Latest Episodes (`_lib/fitContent.ts`). From the
 *  cached reads the sections render (it shows no box, so it waits for all of them). */
export async function SkeletonFitContentRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) return null;
  const vars = contentFitVars(await podcastFitContent(model, await emptySections(model)));
  return <SkeletonFitStyle root={PODCAST_FIT_ROOT} id={PODCAST_FIT_IDS.content} vars={vars} />;
}

/** JSON-LD: no visual output. */
export async function HeadRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  return model ? <PodcastJsonLd model={model} /> : null;
}

/** The click host: a viewer slot, so it knows whether the visitor is signed in from its first
 *  render (`_lib/viewerHoles.tsx`). Renders nothing visible. The slot renders before the gate is
 *  awaited (its signed-out default awaits it), so its hole, the page's first, starts the viewer's
 *  statement in the request's first wave. */
export function ActionHostRegion({ params }: { params: Params }) {
  return (
    <ViewerSlot id="action-host" pending="none">
      <SignedOutActionHost params={params} />
    </ViewerSlot>
  );
}

async function SignedOutActionHost({ params }: { params: Params }) {
  const model = await pageModel(params);
  return model ? <ActionHost ctx={hostCtx(model, false)} nominateHref={model.nominateHref} /> : null;
}

/** The click host's context; the dialogs read the show, not its layout config. */
export function hostCtx(model: PodcastPageModel, isSignedIn: boolean) {
  return { podcast: { ...model.podcast, page_config: undefined }, isSignedIn };
}

// ─── Live / viewer regions ──────────────────────────────────────────────────

/** The show's next event taking questions (`constants/podcastEvents.ts`): a show with events
 *  holds the banner's box; which event is next (or none) is read per request. */
function PanelSlot({ model }: { model: PodcastPageModel }) {
  if (!PODCAST_EVENTS.some((event) => event.podcastSlugs.includes(model.podcast.slug))) return null;
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <LivePanel model={model} />
    </Suspense>
  );
}

async function LivePanel({ model }: { model: PodcastPageModel }) {
  await connection();
  const { podcast } = model;
  const event = nextPodcastEvent(podcast.slug, new Date());
  if (!event) return null;
  return (
    <div {...skeletonTarget("panel")}>
      <PanelWidget event={event} slug={podcast.slug} podcastArt={podcast.image_url} />
    </div>
  );
}

/** The first-visit welcome (no visual output until it decides, after mount): the signed-out one,
 *  or the viewer's (never for someone who follows the show), once the viewer is known. */
export async function WelcomeRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) return null;
  return (
    <ViewerSlot id="welcome" pending="none">
      <PodcastWelcome model={model} />
    </ViewerSlot>
  );
}

/**
 * Per-request side effects (no output), all after or off the response (and the first per-request
 * region, so it starts the live tier's reads: `startLiveReads`): ask ops-runner to seed
 * missing taxonomy and an empty show's topics, keep the episode catalog synced (`services/episodes`
 * `refreshEpisodeCatalog`, the throttled trigger the episodes route shares), and ensure the show's
 * stored share card and SEO default. `connection()` keeps them out of the saved-page render.
 */
export async function SideEffectsRegion({ params }: { params: Params }) {
  const { slug } = await params;
  await connection();
  // The live tier's reads, before the gate: the live holes nested in cached regions find them in flight.
  startLiveReads(slug);
  const model = await loadPodcastPageModel(slug);
  if (!model) return null;
  const { podcast } = model;
  seedMissingTaxonomy({ scope: "podcast", podcastId: podcast.id, categories: podcast.categories, tags: podcast.tags });
  if (model.visible("shape")) {
    // The sections statement's tab counts (the Topics section's own read).
    const totals = await model.data.topics().then((t) => t.totals, degradeTo("topic totals", null, { slug: podcast.slug }));
    if (totals?.all === 0) {
      after(() =>
        submitSeedingEnsure({ scopes: ["podcast"], podcast_id: podcast.id, sections: ["podcast_topics_questions"] }).catch(
          degradeTo("topics seeding request", null, { slug: podcast.slug }),
        ),
      );
    }
  }
  if (model.visible("episodes")) {
    after(() =>
      callService(refreshEpisodeCatalog, { podcastId: podcast.id }).catch(degradeTo("episode catalog sync", null, { slug: podcast.slug })),
    );
  }
  return <ShareImageGate pages={[{ page: "podcast", ids: { podcast: podcast.slug }, seoDefault: seoVariantOf(podcast) }]} />;
}
