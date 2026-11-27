import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import { escapeForScriptTag } from "@/lib/seo/escapeForScriptTag";
import { callService } from "@/lib/services/callService";
import { isSyncStale, refreshEpisodeCatalog } from "@/services/episodes";
import { SectionFailed, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { NavStar, SectionNavBody, SectionNavFrame } from "@/app/_shared/sections/sectionNav/SectionNav";
import { EpisodeHero } from "@/app/_shared/sections/episode/EpisodeHero";
import { decodeSegment, loadEpisodePage, loadEpisodePageModel, type EpisodePageModel } from "../_lib/pageModel";
import { heroModel, liveData } from "../_lib/liveModel";
import { startLiveReads } from "../_lib/firstWave";
import { episodeJsonLd } from "../_lib/metadata";
import { EpisodeSectionColumn } from "../_lib/sectionRegistry";
import { SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { contentFitVars, entityFitVars, EPISODE_FIT_IDS, EPISODE_FIT_ROOT } from "../_lib/skeletonFit";
import { EpisodeRail } from "./Rail";
import { ActionHost } from "./islands/ActionHost";
import type { EpisodeHostCtx } from "./islands/dialogs/types";
import { action, dialog } from "./primitives/delegated";

/**
 * THE PAGE'S REGIONS. `page.tsx` is a static frame; each region below sits in its own
 * `<Suspense>` there, awaits the route's `params` INSIDE that boundary, and belongs to one tier:
 *
 * - **Cached** regions (nav, hero, sections, rail, JSON-LD, the click host) render from the
 *   request-free page model (`loadEpisodePageModel`: the two slugs and the cached gate), so once a
 *   URL is saved they are in its HTML. Each awaits only what it renders: the nav, the hero, the
 *   section column and the rail the gate alone (their parts on other reads are nested boundaries);
 *   the JSON-LD the content statement. Every read started at once by the slugs (`firstWave.ts`).
 * - A gate that could not run is never a 404: the hero says it could not load, the rest render
 *   nothing (logged in the loader).
 * - **Live / viewer** holes read the request inside their own boundary (`liveModel.ts`): the
 *   stats strip and rating chip, the star and saves, the rating form, Ask's sign-in state, the
 *   signed-in thread, the carousel hearts, and the stale-catalog refresh.
 */

type Params = Promise<{ slug: string; episodeSlug: string }>;

async function pageModel(params: Params): Promise<EpisodePageModel | null> {
  const { slug, episodeSlug } = await params;
  return loadEpisodePageModel(decodeSegment(slug), decodeSegment(episodeSlug));
}

// ─── Cached regions ─────────────────────────────────────────────────────────

/** The section nav: back to the show, the pills, the star (a viewer slot), share. */
export async function NavRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) return null;
  return (
    <SectionNavFrame backHref={`/podcasts/${model.podcast.slug}`} backLabel={`Back to ${model.podcast.name}`}>
      <SectionNavBody
        {...skeletonTarget("nav")}
        pills={model.navPills}
        star={
          <ViewerSlot id="star">
            <EpisodeStar model={model} saved={false} />
          </ViewerSlot>
        }
        shareAttrs={dialog("share")}
        shareLabel="Share episode"
      />
    </SectionNavFrame>
  );
}

function EpisodeStar({ model, saved }: { model: EpisodePageModel; saved: boolean }) {
  const attrs = action("episode-save", { episodeId: model.episode.id, kind: "favorite", saved: String(saved), surface: "episode_hero" });
  return <NavStar attrs={attrs} favorited={saved} label="Favorite episode" unlabel="Unfavorite episode" />;
}

/** The viewer's star (a viewer hole); null keeps the unfilled one. */
export async function ViewerEpisodeStar({ model }: { model: EpisodePageModel }) {
  const { favorite } = await liveData(model).viewer();
  return favorite ? <EpisodeStar model={model} saved /> : null;
}

/** The hero. A missing episode 404s here: 200 + noindex for a browser (an HTML-limited bot
 *  already got a real 404 from `generateMetadata`). */
export async function HeroRegion({ params }: { params: Params }) {
  const { slug, episodeSlug } = await params;
  const page = await loadEpisodePage(decodeSegment(slug), decodeSegment(episodeSlug));
  if (page.kind === "missing") notFound();
  if (page.kind === "unavailable") return <SectionFailed title="This episode" />;
  const { model } = page;
  return (
    <div {...skeletonTarget("hero")}>
      <EpisodeHero model={heroModel(model)} fromUrl />
    </div>
  );
}

/** The section column, in the registry's order. */
export async function SectionsRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  return model ? <EpisodeSectionColumn model={model} /> : null;
}

/** The rail: the rating form (a viewer slot) and the share card. */
export async function RailRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  return model ? <EpisodeRail model={model} /> : null;
}

/** The episode's skeleton fit, entity half: the transcript sections and the hero's title, chips and
 *  summary, as CSS variables on the page root (`_lib/skeletonFit.ts` over the shared
 *  `app/_shared/lib/skeletonFit.ts`). Under 500 B, so the saved page carries it inline and the static
 *  skeletons fit the episode from the first paint. */
export async function SkeletonFitEntityRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  return model ? <SkeletonFitStyle root={EPISODE_FIT_ROOT} id={EPISODE_FIT_IDS.entity} vars={entityFitVars(model.episode, model.hasTranscript)} /> : null;
}

/** The skeleton fit, content half: the sections with nothing to render, the first one shown, each
 *  section's height and the campaign line, from the cached reads the sections render. */
export async function SkeletonFitContentRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) return null;
  const [breakdown, ratings, comments, followUps, moreEpisodes, guest] = await Promise.all([
    model.data.breakdown(),
    model.data.ratings(),
    model.data.comments(),
    model.data.followUps(),
    model.data.moreEpisodes(),
    model.data.campaignGuest(),
  ]);
  const vars = contentFitVars({
    hasTranscript: model.hasTranscript,
    takeaways: breakdown.takeaways,
    claims: breakdown.claims,
    chapters: breakdown.chapters,
    ratings,
    comments,
    followUps: followUps.length,
    moreEpisodes: moreEpisodes.length,
    campaignGuest: !!guest?.slug,
  });
  return <SkeletonFitStyle root={EPISODE_FIT_ROOT} id={EPISODE_FIT_IDS.content} vars={vars} />;
}

/** JSON-LD and the share sheet's guest name: no visual output. */
export async function HeadRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) return null;
  const [ratings, guest] = await Promise.all([model.data.ratings(), model.data.campaignGuest()]);
  const graph = episodeJsonLd(model.podcast, model.episode, ratings);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(graph)) }} />
      {/* The nav share sheet's guest (it opens after this has streamed in). */}
      {guest?.name && <span hidden data-share-guest={guest.name} />}
    </>
  );
}

/**
 * The click host, the same for every visitor (the Server Actions read the identity cookie themselves).
 * It sits in the page's one top-level viewer slot: every other slot renders under the gate, so this
 * hole is where a signed-in request starts the viewer's statement, in the first wave beside the gate
 * (`viewerHoles.tsx`).
 */
export function ActionHostRegion({ params }: { params: Params }) {
  return (
    <ViewerSlot id="action-host" pending="none">
      <VisitorActionHost params={params} />
    </ViewerSlot>
  );
}

async function VisitorActionHost({ params }: { params: Params }) {
  const model = await pageModel(params);
  return model ? <ActionHost ctx={hostCtx(model)} /> : null;
}

// ─── Per request ────────────────────────────────────────────────────────────

/**
 * Keeps the show's episode catalog synced when it is stale, after the response:
 * `services/episodes` `refreshEpisodeCatalog`, the throttled trigger the episodes route and the
 * podcast page share. `connection()` keeps it out of the saved-page render. No output. It also starts
 * the live counts, the first thing a request render reaches that awaits no read.
 */
export async function SideEffectsRegion({ params }: { params: Params }) {
  await connection();
  const { slug, episodeSlug } = await params;
  // Request time: the live counts start now, by the slugs, never after the gate.
  startLiveReads(decodeSegment(slug), decodeSegment(episodeSlug));
  const model = await pageModel(params);
  const catalog = model?.catalog;
  if (catalog && isSyncStale(catalog.lastSyncedAt)) {
    after(() =>
      callService(refreshEpisodeCatalog, { podcastId: catalog.podcastId }).catch((error) =>
        console.error("[episode] catalog sync failed", { podcastId: catalog.podcastId, error }),
      ),
    );
  }
  return null;
}

function hostCtx(model: EpisodePageModel): EpisodeHostCtx {
  const { episode, podcast } = model;
  return {
    share: {
      // The Pages route's episode share context. The campaign guest (a cached read) replaces
      // `guestName` when it lands (`HeadRegion`); without one it is the show, as there.
      context: {
        type: "episode",
        title: episode.title,
        guestName: podcast.name,
        date: model.dateLabel,
        duration: model.durationLabel,
      },
      previewImageUrl: episode.image_url ?? podcast.image_url,
      podcastSlug: podcast.slug,
      canonicalUrl: model.canonicalUrl,
    },
  };
}
