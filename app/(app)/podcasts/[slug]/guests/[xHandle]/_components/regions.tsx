import { Suspense } from "react";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { ShareImageGate } from "@/app/_shared/share/ShareImageGate";
import { seedMissingTaxonomy } from "@/app/_shared/lib/seedMissingTaxonomy";
import type { ShareImageRef } from "@/lib/share-templates/registry";
import { loadNominationEntityModel, loadNominationPageModel, type NominationEntityModel, type NominationPageModel } from "../_lib/pageModel";
import { startPageReads } from "../_lib/firstWave";
import { resolveNomineeSlug } from "../_lib/loaders";
import { loadLiveEntityModel, loadLiveModel, seesHiddenNomination } from "../_lib/liveModel";
import { LIST_SKELETON_IDS, NominationSectionList, presentSections } from "../_lib/sectionRegistry";
import { chunkFitVars, SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { comparatorFor, SHAPE_DEFAULT_SORT, SHAPE_EMPTY_HINT } from "@/app/_shared/sections/shape/ShapeBody";
import { SHAPE_DEFAULT_SUBTITLE, SHAPE_DEFAULT_TITLE } from "@/app/_shared/sections/shape/ShapeSection";
import { loadNominationShape } from "../_lib/loaders/sectionPages";
import { buildRailSupporters, hasPublicPledges, parseRailSort } from "../_lib/railSupporters";
import { contextFitOf } from "./sections/ContextSection";
import { voicesFitOf } from "./sections/VoicesSection";
import { deepDiveLinks, truncateDescription } from "./sections/DeepDiveSection";
import { supportersHeading } from "./sections/SupportersSection";
import { contentFitVars, entityFitVars, NOMINATION_FIT_IDS, NOMINATION_FIT_ROOT, pledgesPhoneDelta } from "../_lib/skeletonFit";
import { organizationDisplayName } from "@/lib/pledging/organizationLogo";
import { NOMINATION_PLEDGE_SECTION_COPY as COPY } from "@/lib/nomination/nominationPledgeCopy";
import type { PublicBeneficiaryListResponse } from "@/interfaces/pledge";
import { catalystsFirstPage } from "./sections/CatalystsSection";
import { buildRelatedCards } from "../_lib/relatedCards";
import { championFaces } from "../_lib/championedBy";
import type { LiveRequest } from "../_lib/sectionTypes";
import { CanonicalGuestSegment } from "./islands/CanonicalGuestSegment";
import { ActionHost } from "./islands/ActionHost";
import { PageViewRecorder } from "./islands/PageViewRecorder";
import { NominationJsonLd } from "./NominationJsonLd";
import { SectionNavBody } from "./sections/SectionNav";
import { PresentedByStrip } from "./sections/PresentedByStrip";
import { HeroSection } from "./sections/HeroSection";
import { PulseSection } from "./sections/PulseSection";
import { Breadcrumbs } from "./sections/Breadcrumbs";
import { MobileStickyVote, SignFormCard } from "./rail/SignFormCard";
import { ChampionHub } from "./champion/ChampionHub";
import { ProgressBannerHole, WelcomeHole } from "./champion/slots";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import type { SessionViewer } from "@/app/_shared/lib/viewer/session";
import { PulseSkeleton } from "./skeletons";

/**
 * THE PAGE'S REGIONS. `page.tsx` is a static frame; each region below sits in its own
 * `<Suspense>` there, awaits the route's `params` INSIDE that boundary, and belongs to one tier:
 *
 * - **Cached** regions render from a request-free model (params + cached reads), so once a URL is
 *   saved they are in its HTML, in place. Each awaits only what it renders (docs/playbooks/page.md
 *   §2): the entity model (`core` alone) for the hero, the breadcrumbs, the head, the pulse's frame
 *   and the side effects, the section list; the page model (+ `pledgeReady`) only where pledging shows;
 *   a section its own read.
 * - **Live** regions build the live model (`loadLiveModel`: the live counts and reads, the query
 *   string) inside their own boundary; they are holes, never saved, each with a skeleton of its
 *   final size. They render the signed-out version inside a `ViewerSlot`, whose hole renders the
 *   same region for a signed-in viewer (`live.viewer`) on the server.
 *
 * A hidden page: every cached region renders only behind `SeesHidden`, which needs a viewer, so
 * a render (none) 404s it for everyone; an admin or the show's manager sees it through the
 * hidden-page preview (`not-found.tsx`, `viewerActions.ts`).
 */

type Params = LiveRequest["params"];

/** The route's slugs, with every page read started (one wave, `firstWave.ts`) before any is awaited. */
async function routeOf(params: Params) {
  const { slug, xHandle } = await params;
  const nomineeSlug = await resolveNomineeSlug(slug, xHandle);
  if (nomineeSlug) startPageReads(slug, nomineeSlug);
  return { slug, xHandle };
}

/** The entity model (`core` alone): for a region that renders nothing of pledging. */
async function entityModel(params: Params) {
  const { slug, xHandle } = await routeOf(params);
  return loadNominationEntityModel(slug, xHandle);
}

/** The page model (the entity model + `pledgeReady`): for a region that shows pledging. */
async function pageModel(params: Params) {
  const { slug, xHandle } = await routeOf(params);
  return loadNominationPageModel(slug, xHandle);
}

/** A hidden page's content, for an admin or the show's manager only (the preview action's viewer). */
async function SeesHidden({
  podcastId,
  viewer,
  orNotFound,
  children,
}: {
  podcastId: string;
  viewer: SessionViewer | null;
  orNotFound?: boolean;
  children: React.ReactNode;
}) {
  if (await seesHiddenNomination(podcastId, viewer)) return <>{children}</>;
  if (orNotFound) notFound();
  return null;
}

function gated(model: NominationEntityModel, viewer: SessionViewer | null | undefined, node: React.ReactNode, orNotFound = false) {
  return model.hidden ? (
    <SeesHidden podcastId={model.core.podcast.id} viewer={viewer ?? null} orNotFound={orNotFound}>
      {node}
    </SeesHidden>
  ) : (
    node
  );
}

// ─── Cached regions ─────────────────────────────────────────────────────────

/** The hero (and the presenting sponsor above it). A missing pair 404s here: 200 + noindex
 *  for a browser (an HTML-limited bot already got a real 404 from `generateMetadata`). */
export async function HeroRegion(live: LiveRequest) {
  const result = await entityModel(live.params);
  if (result.kind === "missing") notFound();
  const { model } = result;
  return gated(
    model,
    live.viewer,
    <div {...skeletonTarget("hero")} className="space-y-16">
      <PresentedByStrip model={model} />
      <HeroSection model={model} live={live} />
    </div>,
    true,
  );
}

/** The section nav's pills and buttons (the frame and back link are static). */
export async function NavRegion(live: LiveRequest) {
  const result = await pageModel(live.params);
  if (result.kind !== "ok") return null;
  return gated(result.model, live.viewer, <SectionNavBody model={result.model} live={live} />);
}

/** Every registry section, in the page's own order (`_lib/sectionRegistry.tsx`). */
export async function SectionsRegion(live: LiveRequest) {
  const result = await entityModel(live.params);
  if (result.kind !== "ok") return null;
  return gated(result.model, live.viewer, <NominationSectionList model={result.model} live={live} />);
}

/** The nomination's skeleton fit, entity half: its section order, what its layout leaves out, its
 *  hero's parts and the breadcrumbs' date line, as CSS variables on the page root
 *  (`_lib/skeletonFit.ts` over the shared `app/_shared/lib/skeletonFit.ts`). Under 500 B, so the
 *  saved page carries it inline and the static skeletons fit the nomination from the first paint.
 *  A hidden page writes none (its regions are a 404 for a render). */
export async function SkeletonFitEntityRegion({ params }: { params: Params }) {
  const result = await pageModel(params);
  if (result.kind !== "ok" || result.model.hidden) return null;
  return <SkeletonFitStyle root={NOMINATION_FIT_ROOT} id={NOMINATION_FIT_IDS.entity} vars={entityFitVars(result.model, LIST_SKELETON_IDS)} />;
}

/** The skeleton fit, content half: the sections with nothing to render, the bodies that follow
 *  their rows (catalysts, shape, supporters, related) and the hero's "to discuss" and "Championed
 *  by", from the cached reads the sections render. */
export async function SkeletonFitContentRegion({ params, chunk }: { params: Params; chunk: number }) {
  const result = await pageModel(params);
  if (result.kind !== "ok" || result.model.hidden) return null;
  const { model } = result;
  const { podcast, nominee } = model.core;
  const [present, catalysts, sections, discovery, shapeRows, beneficiary, voices, links] = await Promise.all([
    presentSections(model),
    model.core.nomination ? catalystsFirstPage(model) : Promise.resolve({ catalysts: [], total: 0 }),
    model.data.sections(),
    model.data.discovery(),
    loadNominationShape(model.routeParams.slug, model.routeParams.xHandle).then((page) => page.rows),
    model.pledgeReady ? model.data.beneficiary() : Promise.resolve(null),
    voicesFitOf(model),
    deepDiveLinks(model),
  ]);
  const related = buildRelatedCards({ podcast, nominee, xHandle: model.xHandle, discovery });
  // Supporters opens on Featured when anything is featured (`SupportersSection`), else All.
  type Sig = { comment?: string | null };
  const featured = (sections.featuredSignatures ?? []) as Sig[];
  const onFeatured = (sections.totalFeaturedSignatures ?? 0) > 0 || featured.length > 0;
  const signatures = (onFeatured ? featured : (sections.signatures ?? [])) as Sig[];
  const signatureTotal = (onFeatured ? sections.totalFeaturedSignatures : sections.totalSignatures) ?? 0;
  const topics = [...(sections.topics ?? []), ...(sections.questions ?? [])];
  const stats = model.core.pledgeStats as Record<string, unknown> | null;
  const railSort = parseRailSort(null, model.pledgeReady, hasPublicPledges(stats));
  const publicBackers = Math.max(0, Number(stats?.unique_backers ?? 0) - Number(stats?.private_backer_count ?? 0));
  const votesOn = (rows: { votes_count?: number | null }[] | undefined) => (rows ?? []).reduce((n, t) => n + (t.votes_count || 0), 0);
  const vars = contentFitVars({
    empty: present.filter((s) => s.visible && !s.present && s.id !== "sponsor" && s.id !== "pledges").map((s) => s.id),
    deepDive: present.some((s) => s.id === "deep_dive" && s.present),
    catalysts: catalysts.catalysts,
    catalystsTotal: catalysts.total,
    shape: {
      title: model.titleFor("shape") || SHAPE_DEFAULT_TITLE,
      subtitle: model.subtitleFor("shape") || SHAPE_DEFAULT_SUBTITLE,
      rows: [...shapeRows].sort(comparatorFor(SHAPE_DEFAULT_SORT)).map((r) => ({
        title: r.title,
        description: r.description,
        suggested: r.source === "ai" && (r.votes_count || 0) === 0,
      })),
      emptyHint: SHAPE_EMPTY_HINT,
    },
    supporters: {
      ...supportersHeading(model),
      comments: signatures.map((s) => s.comment ?? null),
      hasMore: signatureTotal > signatures.length,
    },
    context: contextFitOf(model),
    voices,
    deepDiveLinks: links.map((l) => (l.description ? truncateDescription(l.description) : l.asset_url)),
    // The vote card's list from the cached voters (its boosters and backers are live).
    // The vote card's list: its public backers when it opens on them (`parseRailSort`), else the cached
    // voters (its boosters and backers are live).
    voteRows: railSort === "pledgers" ? publicBackers : buildRailSupporters({ signatures: sections.signatures ?? [], boosts: [], board: [] }, "recent").length,
    pledgesLatest: model.pledgeReady && publicBackers > 0 ? publicBackers : null,
    statsSub: votesOn(sections.topics) >= 10 || votesOn(sections.questions) >= 10,
    relatedLists: [
      ...(related.moreVoicesOnPodcast.length ? [`More voices on ${(podcast.name ?? "").trim()}`] : []),
      ...(related.whereElseShouldAppear.length ? [`Where else should ${model.nomineeName.trim()} appear?`] : []),
    ],
    pledgesPhone: model.pledgeReady ? pledgesPhone(model, beneficiary as PublicBeneficiaryListResponse | null) : null,
    discuss: model.visible("topics_carousel") && topics.length > 0,
    championed: model.visible("catalysts") && championFaces(catalysts.catalysts, catalysts.total).faces.length > 0,
  });
  // Two holes (`NOMINATION_FIT_IDS.content`), each a `<style>` under React's 500 B outlining threshold (`chunkFitVars`).
  const ids = NOMINATION_FIT_IDS.content;
  return <SkeletonFitStyle root={NOMINATION_FIT_ROOT} id={ids[chunk]} vars={chunkFitVars(NOMINATION_FIT_ROOT, vars, ids)[chunk] ?? {}} />;
}

/** The Pledges section's phone delta for the fit: its subtitle and first cause, as `PledgesSection` words them. */
function pledgesPhone(model: NominationPageModel, cause: PublicBeneficiaryListResponse | null) {
  const causes = cause ? (cause.beneficiaries?.length ? cause.beneficiaries : [cause]) : [];
  const first = causes[0] ? organizationDisplayName(causes[0].organization) : "";
  const subtitle =
    model.subtitleFor("pledges") ||
    (causes.length > 1 ? COPY.subtitleManyCauses(causes.length) : first ? COPY.subtitleWithBeneficiary(first) : COPY.subtitle);
  const stats = model.core.pledgeStats as Record<string, number | string | null> | null;
  return pledgesPhoneDelta({ subtitle, causeName: first, backers: Number(stats?.unique_backers ?? 0) });
}

export async function BreadcrumbsRegion({ params, viewer }: { params: Params; viewer?: SessionViewer | null }) {
  const result = await entityModel(params);
  if (result.kind !== "ok") return null;
  return gated(
    result.model,
    viewer,
    <div {...skeletonTarget("breadcrumbs")}>
      <Breadcrumbs model={result.model} />
    </div>,
  );
}

/** JSON-LD and the legacy-handle address swap: no visual output. */
export async function HeadRegion({ params, viewer }: { params: Params; viewer?: SessionViewer | null }) {
  const result = await entityModel(params);
  if (result.kind !== "ok") return null;
  const { model, segment } = result;
  return gated(
    model,
    viewer,
    <>
      {segment !== model.routeParams.xHandle && <CanonicalGuestSegment nomineeSlug={model.routeParams.xHandle} />}
      <NominationJsonLd model={model} />
    </>,
  );
}

/** The stats card + live band: its frame knows which of the two show (cached); the numbers
 *  and the ticker are a live hole. */
export async function PulseRegion(live: LiveRequest) {
  const result = await entityModel(live.params);
  if (result.kind !== "ok") return null;
  const { model } = result;
  const showStats = model.visible("stats");
  const showChiron = model.visible("activity_chiron");
  if (!showStats && !showChiron) return null;
  return gated(
    model,
    live.viewer,
    <Suspense fallback={<PulseSkeleton showStats={showStats} showChiron={showChiron} />}>
      <div {...skeletonTarget("pulse")}>
        <LivePulse {...live} />
      </div>
    </Suspense>,
  );
}

async function LivePulse(live: LiveRequest) {
  const model = await loadLiveEntityModel(live.params, live.searchParams, live.viewer ?? null);
  return model ? <PulseSection model={model} /> : null;
}

/** The click host: a viewer slot, the anonymous host or the viewer's (signed in, with their invite
 *  code) from its first render. Renders nothing visible. */
export async function ActionHostRegion(live: LiveRequest) {
  const result = await pageModel(live.params);
  if (result.kind !== "ok") return null;
  const { model } = result;
  return gated(
    model,
    live.viewer,
    <ViewerSlot id="action-host" pending="none">
      <ActionHost ctx={model.flowCtx} />
    </ViewerSlot>,
  );
}

// ─── Live / viewer regions ──────────────────────────────────────────────────

export async function BannerRegion(live: LiveRequest) {
  const model = await loadLiveModel(live.params, live.searchParams, live.viewer ?? null);
  if (!model) return null;
  return (
    <div {...skeletonTarget("banner")}>
      <ProgressBannerHole model={model} />
    </div>
  );
}

export async function WelcomeRegion(live: LiveRequest) {
  const model = await loadLiveModel(live.params, live.searchParams, live.viewer ?? null);
  return model ? <WelcomeHole model={model} /> : null;
}

export async function VoteCardRegion({ variant, ...live }: LiveRequest & { variant: "rail" | "mobile" }) {
  const model = await loadLiveModel(live.params, live.searchParams, live.viewer ?? null);
  if (!model) return null;
  return (
    <div {...skeletonTarget(variant === "rail" ? "vote-card" : "vote-card-mobile")}>
      <SignFormCard model={model} variant={variant} />
    </div>
  );
}

export async function MobileStickyRegion(live: LiveRequest) {
  const model = await loadLiveModel(live.params, live.searchParams, live.viewer ?? null);
  return model ? <MobileStickyVote model={model} /> : null;
}

export async function HubCardRegion(live: LiveRequest) {
  const model = await loadLiveModel(live.params, live.searchParams, live.viewer ?? null);
  if (!model) return null;
  return (
    <div {...skeletonTarget("hub-card")}>
      <ChampionHub model={model} part="hub-card" />
    </div>
  );
}

/**
 * Per-request side effects (no visible output): ask ops-runner to seed missing taxonomy, ensure the
 * page's stored share cards (both after the response), and the page-view recorder, which counts
 * the load from the browser. Kept per request as before; `connection()` keeps them out of the
 * saved-page render.
 */
export async function SideEffectsRegion({ params }: { params: Params }) {
  await connection();
  const result = await entityModel(params);
  if (result.kind !== "ok" || result.model.hidden) return null;
  const { model } = result;
  const { podcast, nominee, resolvedNominee, metadataRow } = model.core;
  const nomineeProfileId = resolvedNominee.id ?? nominee?.id;
  if (podcast.id && nomineeProfileId) {
    seedMissingTaxonomy({
      scope: "nomination",
      podcastId: podcast.id,
      profileId: nomineeProfileId,
      xHandle: resolvedNominee.x_handle ?? nominee?.x_handle,
      tags: metadataRow?.tags,
    });
  }
  const pages = nominationSharePages(model);
  return (
    <>
      {podcast.id && nomineeProfileId && <PageViewRecorder podcastId={podcast.id} nomineeProfileId={nomineeProfileId} />}
      {pages && <ShareImageGate pages={pages} />}
    </>
  );
}

/** The pages whose default images this page shows (the nomination's, the show's, the speaker's), by slugs; null without them. */
function nominationSharePages(model: NominationEntityModel): ShareImageRef[] | null {
  const { podcast, nominee } = model.core;
  const identity = nominee?.slug;
  if (!podcast.slug || !identity) return null;
  return [
    { page: "nomination", ids: { podcast: podcast.slug, person: identity } },
    { page: "podcast", ids: { podcast: podcast.slug } },
    { page: "speaker", ids: { person: identity } },
  ];
}
