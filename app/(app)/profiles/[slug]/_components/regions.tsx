import { notFound } from "next/navigation";
import { connection } from "next/server";
import { LogOut } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { SITE_URL } from "@/lib/seo";
import { escapeForScriptTag } from "@/lib/seo/escapeForScriptTag";
import { buildPersonProfileJsonLd } from "@/lib/seo/jsonld";
import type { SearchParams } from "@/app/_shared/lib/urlState";
import type { FavoriteEpisodeRow } from "@/utils/favoriteItems";
import { ShareImageGate } from "@/app/_shared/share/ShareImageGate";
import { seedMissingTaxonomy } from "@/app/_shared/lib/seedMissingTaxonomy";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";
import { SectionNavBody, SectionNavFrame } from "@/app/_shared/sections/sectionNav/SectionNav";
import { AdminHub } from "@/app/_shared/islands/AdminHub";
import { SignOutButton } from "@/app/(app)/_components/shell/islands/ChromeControls";
import { loadProfilePageModel, type ProfilePageModel } from "../_lib/pageModel";
import { startProfileLiveReads } from "../_lib/firstWave";
import { liveData, requestedView } from "../_lib/liveModel";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { decodeSegment, redirectLegacySegment } from "../_lib/legacyAddress";
import { profileHubEntity } from "../_lib/hubEntity";
import { LIST_SKELETON_IDS, presentSections, renderedSectionIds, SpeakerSectionList } from "../_lib/sectionRegistry";
import { entityFitVars, fanContentFitVars, ownerFitVars, PROFILE_FIT_IDS, PROFILE_FIT_ROOT, speakerContentFitVars, VIEWER_FIT_LANDED } from "../_lib/skeletonFit";
import { BOARD_MAX_PAGE } from "../_lib/loaders/speaker";
import { loadProfileEntity, seoVariantOf } from "../_lib/loaders";
import { SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { PLEDGE_DISCOVERY_COPY } from "@/lib/pledging/discoveryCopy";
import { formatCents } from "@/lib/pledging/shared";
import type { SectionProps } from "../_lib/sectionTypes";
import { SpeakerHero, socialLinksFor } from "./hero/SpeakerHero";
import { SpeakerStarButton } from "./hero/SpeakerStar";
import { SpeakerWelcome } from "./hero/SpeakerWelcome";
import { FanBody, FanHero, FanNav, ownerSeesPrompt } from "./fan/FanView";
import { activityEmptyLine, activityExtraLinesOnPhone } from "./fan/FanActivity";
import { activityCardFit, FindMoreSpeakers } from "./sections/SpeakerSections";
import { swipeTitleOf } from "./sections/PlaySections";
import { ActionHost } from "./islands/ActionHost";
import type { ProfileHostCtx } from "./islands/dialogs/types";
import { dialog } from "./primitives/delegated";

/**
 * THE PAGE'S REGIONS. `page.tsx` is a static frame; each region below sits in its own
 * `<Suspense>` there, awaits the route's `params` INSIDE that boundary, and belongs to one tier:
 *
 * - **Cached** regions (nav, hero, body, JSON-LD) render the DEFAULT view (the admin's override,
 *   else node_type) from the request-free page model (`loadProfilePageModel`: the slug and the
 *   cached gate), so once a URL is saved they are in its HTML. Each wraps its output in
 *   `data-profile-view`, so the forced view can hide it.
 * - **Live** holes read the request inside their own boundary (`liveModel.ts`): the counts, and
 *   the forced view (a `?v=` naming the other view renders that view whole and hides the default
 *   one).
 * - **Viewer** spots (the stars, the owner's controls, the welcome, the owner's forced view) are
 *   `ViewerSlot`s holding the visitor's default; their holes read the session on the server and
 *   stream the viewer's version in the page's response (`_lib/viewerHoles.tsx`), the click host too.
 */

type Params = Promise<{ slug: string }>;
type Search = Promise<SearchParams>;
type RouteProps = { params: Params; searchParams: Search };

/** The flex column both views sit in (the fan view's parts paint their own background). */
export const PROFILE_FRAME = "flex min-h-screen flex-col overflow-x-clip bg-white text-gray-900 dark:bg-[#0e0b16] dark:text-white";
export const PROFILE_MAIN = "flex flex-1 flex-col";

async function routeSlug(params: Params): Promise<string> {
  return decodeSegment((await params).slug);
}

async function pageModel(params: Params): Promise<ProfilePageModel | null> {
  return loadProfilePageModel(await routeSlug(params));
}

/** The model for the view this request shows: the default, or the one a `?v=` forces. */
async function requestModel({ params, searchParams }: RouteProps): Promise<ProfilePageModel | null> {
  const [slug, forced] = await Promise.all([routeSlug(params), requestedView(searchParams)]);
  return loadProfilePageModel(slug, forced);
}

// ─── Cached regions ─────────────────────────────────────────────────────────

/** The section nav (speaker) or the Back row (fan). */
export async function NavRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) return null;
  return model.view === "speaker" ? (
    <div className="contents" data-profile-view="speaker">
      <SpeakerNav model={model} />
    </div>
  ) : (
    <FanNav model={model} />
  );
}

/** The hero. A missing profile 308s when the segment is a username or handle, else 404s here:
 *  200 + noindex for a browser, when the proxy's 404 check let it through (`proxy.ts`). */
export async function HeroRegion({ params, searchParams }: RouteProps) {
  const slug = await routeSlug(params);
  const model = await loadProfilePageModel(slug);
  if (!model) {
    await redirectLegacySegment(slug, searchParams);
    notFound();
  }
  return <ViewHero model={model} />;
}

/** Everything below the hero: the speaker's sections, or the fan's (the visitor's version). */
export async function BodyRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  return model ? <ViewBody model={model} owner={false} /> : null;
}

/** The profile's skeleton fit, entity half: its view, the speaker's section order and the heroes'
 *  variable lines, as CSS variables on the page root (`_lib/skeletonFit.ts` over the shared
 *  `app/_shared/lib/skeletonFit.ts`). Under 500 B, so the saved page carries it inline and the
 *  static skeletons fit the profile from the first paint. */
export async function SkeletonFitEntityRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) return null;
  const entity = model.view === "speaker" ? await loadProfileEntity(model.routeSlug) : null;
  const hosts = (entity?.hosted.length ?? 0) > 0;
  const vars = entityFitVars(model, {
    listIds: LIST_SKELETON_IDS,
    renderedIds: renderedSectionIds(model),
    socials: model.view === "speaker" ? socialLinksFor(model).length : 0,
    hosts,
    swipeTitle: model.view === "speaker" ? swipeTitleOf(model) : undefined,
    nominated: entity ? entity.nominated : undefined,
  });
  return <SkeletonFitStyle root={PROFILE_FIT_ROOT} id={PROFILE_FIT_IDS.entity} vars={vars} />;
}

/** The skeleton fit, content half: the speaker's sections with nothing to render, the podium, the
 *  pledge and stats lines; the fan's list lengths. From the cached reads the regions render. */
export async function SkeletonFitContentRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  if (!model) return null;
  if (model.view === "fan") {
    const [podcasts, speakers, nominations, episodes, activity] = await Promise.all([
      model.data.podcastFavorites(),
      model.data.speakerFavorites(),
      model.data.nominationFavorites(),
      model.data.episodeActivity(),
      model.data.fanActivity(1),
    ]);
    const vars = fanContentFitVars({
      quadrants: { p: podcasts.length, s: speakers.length, n: nominations.length, e: episodes.favorites.length },
      activityRows: activity.rows.length,
      activityExtraLinesM: activityExtraLinesOnPhone(activity.rows),
      showMore: activity.rows.length < activity.total,
      activityEmpty: activityEmptyLine(model.displayName, false),
    });
    return <SkeletonFitStyle root={PROFILE_FIT_ROOT} id={PROFILE_FIT_IDS.content} vars={vars} />;
  }
  const [sections, board, stats, fans, activity, appearances] = await Promise.all([
    presentSections(model),
    model.data.board(model.boardCount),
    model.data.statsCached(model.boardCount),
    model.visible("community") ? model.data.topFans() : Promise.resolve([]),
    model.data.speakerActivity(),
    model.data.appearances(),
  ]);
  const pledge = board.pledge_summary;
  const badges = board.nominations.map(
    (n) => Number(model.pledgingUi && (n.pledge_total_cents ?? 0) > 0) + Number((n.boost_total_cents ?? 0) > 0),
  );
  const vars = speakerContentFitVars({
    empty: sections.filter((s) => !s.present).map((s) => s.id),
    topics: sections.some((s) => s.id === "topics" && s.present),
    board: {
      rows: board.nominations.length,
      badged: badges.filter((b) => b === 2).length,
      oneBadge: badges.filter((b) => b === 1).length,
      more: board.nominations.length < board.pagination.total && 1 < BOARD_MAX_PAGE,
    },
    fans: fans.length,
    activity: activity.feed.slice(0, 10).map(activityCardFit),
    appearances: appearances.length,
    podium: board.nominations.some((n) => n.podcast?.name),
    pledgeLine:
      model.pledgingUi && pledge && pledge.total_amount_cents > 0
        ? PLEDGE_DISCOVERY_COPY.speakerAggregate(formatCents(pledge.total_amount_cents), model.displayName, pledge.nomination_count)
        : null,
    statsLine: stats.active_nominations > 0 || stats.total_signatures > 0 || stats.fan_count > 0,
  });
  return <SkeletonFitStyle root={PROFILE_FIT_ROOT} id={PROFILE_FIT_IDS.content} vars={vars} />;
}

/** The skeleton fit, per viewer (the page's `fit` viewer hole's default): every answer shows the
 *  parts a signed-in visitor's own version may resize (`VIEWER_GATED`). A `<style>`, no box. */
export function ViewerFitLanded() {
  return <SkeletonFitStyle root={PROFILE_FIT_ROOT} id={PROFILE_FIT_IDS.viewer} vars={VIEWER_FIT_LANDED} />;
}

/** The skeleton fit for the fan view's owner (the `fit` hole): their buttons' rows, the favorites
 *  prompt, their body's own parts. No read of its own: the owner check is the session's, the lists
 *  the page's. Null (the landed default) for anyone else, and on a failed read. */
export async function ViewerFit({ model }: SectionProps) {
  if (model.view !== "fan" || !(await liveData(model).isOwner())) return null;
  let prompt: boolean;
  try {
    prompt = await ownerSeesPrompt(model);
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[profile] viewer skeleton fit failed", error);
    return null;
  }
  const vars = ownerFitVars({ pledgingUi: model.pledgingUi, prompt, activityEmpty: activityEmptyLine(model.displayName, true) });
  return <SkeletonFitStyle root={PROFILE_FIT_ROOT} id={PROFILE_FIT_IDS.viewer} vars={vars} />;
}

/** JSON-LD: no visual output. */
export async function HeadRegion({ params }: { params: Params }) {
  const model = await pageModel(params);
  return model ? <ProfileJsonLd model={model} /> : null;
}

// ─── Live / viewer regions ──────────────────────────────────────────────────

/** `?v=` named the view the default does not show: that view, whole, with the default one
 *  hidden; the owner's copy of it once the viewer is known. Nothing otherwise (no output on almost
 *  every page, so no fallback). */
export async function ForcedViewRegion(route: RouteProps) {
  const [base, model] = await Promise.all([pageModel(route.params), requestModel(route)]);
  if (!base || !model || model.view === base.view) return null;
  return (
    <ViewerSlot id="forced">
      <ForcedView base={base} model={model} owner={false} />
    </ViewerSlot>
  );
}

function ForcedView({ base, model, owner, watchlist }: { base: ProfilePageModel; model: ProfilePageModel; owner: boolean; watchlist?: FavoriteEpisodeRow[] }) {
  return (
    <>
      <style>{`[data-profile-view="${base.view}"]{display:none}`}</style>
      <div className={PROFILE_FRAME}>
        {model.view === "speaker" ? <SpeakerNav model={model} /> : <FanNav model={model} />}
        <main className={PROFILE_MAIN}>
          <ViewHero model={model} />
          <ViewBody model={model} owner={owner} watchlist={watchlist} />
          {owner && model.view === "speaker" && <OwnerSignOut />}
        </main>
      </div>
    </>
  );
}

/** The owner's copy of a forced view (a viewer hole); null for anyone else. */
export async function ViewerForcedView({ base, model }: { base: ProfilePageModel; model: ProfilePageModel }) {
  const live = liveData(model);
  if (model.view === base.view || !(await live.isOwner())) return null;
  const watchlist = model.view === "fan" ? await live.watchlist() : undefined;
  return <ForcedView base={base} model={model} owner watchlist={watchlist} />;
}

/** The owner's own page (default view), once the viewer is known (no output for anyone else). */
export async function OwnerRegion(route: RouteProps) {
  const model = await requestModel(route);
  const base = await pageModel(route.params);
  if (!model || !base || model.view !== base.view) return null;
  return <ViewerSlot id="owner">{null}</ViewerSlot>;
}

/** The speaker's own sign-out row (a viewer hole); null for anyone else. A fan's own page is
 *  its `fan-body` slot. */
export async function ViewerOwner({ base, model }: { base: ProfilePageModel; model: ProfilePageModel }) {
  if (model.view !== base.view || model.view !== "speaker" || !(await liveData(model).isOwner())) return null;
  return <OwnerSignOut />;
}

/** The fan's owner body (a viewer hole: pledges, Add / remove, the watchlist, their copy,
 *  sign-out) in place of the visitor's; null for anyone else. */
export async function ViewerFanBody({ model }: SectionProps) {
  const live = liveData(model);
  if (!(await live.isOwner())) return null;
  return <FanBody model={model} owner watchlist={await live.watchlist()} />;
}

/** The click host: a viewer slot, so it knows the visitor (signed in, the owner) from its first
 *  render (`_lib/viewerHoles.tsx`). Renders nothing visible. The slot does not wait for the gate, so a
 *  signed-in visitor's hole starts the viewer's statement in the request's first wave. */
export function ActionHostRegion(route: RouteProps) {
  return (
    <ViewerSlot id="action-host" pending="none">
      <VisitorActionHost params={route.params} />
    </ViewerSlot>
  );
}

/** The visitor's click host (the slot's default). */
async function VisitorActionHost({ params }: { params: Params }) {
  const model = await pageModel(params);
  return model ? <ActionHost ctx={hostCtx(model)} /> : null;
}

/** The speaker's first-visit welcome (no visual output until it decides, after mount): the
 *  visitor's, or the viewer's (never for a follower or the speaker themself) once they are known. */
export async function WelcomeRegion(route: RouteProps) {
  const model = await requestModel(route);
  if (model?.view !== "speaker") return null;
  return (
    <ViewerSlot id="welcome" pending="none">
      <SpeakerWelcome model={model} />
    </ViewerSlot>
  );
}

/** Per-request side effects (no output), after the response: ask ops-runner to seed a speaker's
 *  missing taxonomy, and ensure their stored share card and SEO default. `connection()` keeps them out of the
 *  saved-page render. */
export async function SideEffectsRegion(route: RouteProps) {
  await connection();
  // Request time: the live statement starts beside the cached ones (the stats holes find it in flight).
  startProfileLiveReads(await routeSlug(route.params));
  const model = await requestModel(route);
  if (model?.view !== "speaker") return null;
  const { profile } = model;
  seedMissingTaxonomy({ scope: "speaker", profileId: profile.id, categories: profile.categories, tags: profile.tags });
  // Share images are addressed by slugs only.
  return profile.slug ? <ShareImageGate pages={[{ page: "speaker", ids: { person: profile.slug }, seoDefault: seoVariantOf(profile) }]} /> : null;
}

// ─── The views' parts ───────────────────────────────────────────────────────

/** `KOLProfileView`'s section nav: Overview + the visible sections, the star (a viewer hole), share, the hub. */
function SpeakerNav({ model }: SectionProps) {
  return (
    <SectionNavFrame backHref="/speakers" backLabel="Back to Speakers">
      <SectionNavBody
        {...skeletonTarget("nav")}
        pills={[{ id: "hero", label: "Overview" }, ...model.navSections]}
        star={
          <ViewerSlot id="nav-star">
            <SpeakerStarButton model={model} favorited={false} variant="nav" />
          </ViewerSlot>
        }
        shareAttrs={dialog("share", { kind: "speaker" })}
        shareLabel="Share speaker"
        admin={<AdminHub entity={profileHubEntity(model)} />}
      />
    </SectionNavFrame>
  );
}

/** The viewer's filled nav star (a viewer hole); null keeps the empty one. */
export async function ViewerNavStar({ model }: SectionProps) {
  return (await liveData(model).favorited()) ? <SpeakerStarButton model={model} favorited variant="nav" /> : null;
}

function ViewHero({ model }: SectionProps) {
  return model.view === "speaker" ? (
    <section id="hero" data-section-ref-key="hero" data-profile-view="speaker" {...skeletonTarget("hero")}>
      <SpeakerHero model={model} />
    </section>
  ) : (
    <FanHero model={model} />
  );
}

function ViewBody({ model, owner, watchlist }: SectionProps & { owner: boolean; watchlist?: FavoriteEpisodeRow[] }) {
  return model.view === "speaker" ? (
    <div className="contents" data-profile-view="speaker">
      <SpeakerSectionList model={model} />
      <FindMoreSpeakers />
    </div>
  ) : owner ? (
    <FanBody model={model} owner watchlist={watchlist} />
  ) : (
    // The owner's body streams from its hole; nobody sees the visitor's version first.
    <ViewerSlot id="fan-body">
      <FanBody model={model} owner={false} />
    </ViewerSlot>
  );
}

/** Own-profile sign out, only when this speaker's profile is claimed by the viewer. QA-14 / Relay #469. */
function OwnerSignOut() {
  return (
    <section className={SECTION_FRAME}>
      <div className={`${SECTION_CONTAINER} flex justify-center`}>
        <SignOutButton className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <LogOut className="mr-2 h-4 w-4" />
          Sign out
        </SignOutButton>
      </div>
    </section>
  );
}

export function hostCtx(model: ProfilePageModel): ProfileHostCtx {
  const { profile } = model;
  return {
    profileId: profile.id,
    share: {
      name: model.displayName,
      xHandle: model.xHandle ?? undefined,
      slug: profile.slug ?? undefined,
      imageUrl: profile.image_url ?? undefined,
      canonicalUrl: model.canonicalUrl,
    },
    detailsView: {
      event: ANALYTICS_EVENTS.profile.detailsView,
      props: {
        profile_username: profile.username,
        profile_type: profile.node_type,
        view: model.view,
        view_source: model.viewSource,
        source: "profile_page",
        profile_id: profile.id,
        profile_x_handle: profile.x_handle,
      },
    },
  };
}

/**
 * The Pages route's structured data (`Person` + `ProfilePage`) for the canonical URL's view: the
 * speaker view names the shows it is nominated on (the board's first five); the fan view none.
 */
async function ProfileJsonLd({ model }: SectionProps) {
  const { profile } = model;
  const nominations = model.view === "speaker" ? (await model.data.ranking(model.boardCount)).nominations.slice(0, 5) : [];
  const graph = buildPersonProfileJsonLd({
    siteUrl: SITE_URL,
    profile: {
      // The builder derives the page URL from this field: the slug, as the canonical.
      username: model.identifier,
      x_handle: profile.x_handle,
      display_name: [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.username || "Profile",
      bio: profile.bio,
      image_url: profile.image_url,
    },
    podNominations: nominations.map((n) => ({ podcast: n.podcast ? { name: n.podcast.name } : null })),
  });
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(graph)) }} />;
}
