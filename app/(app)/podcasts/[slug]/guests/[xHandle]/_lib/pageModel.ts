import { cache } from "react";
import { generateDisplayName } from "@/utils/utils";
import { SITE_URL } from "@/lib/seo";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { isPledgingUiHost } from "@/lib/pledging/hostname";
import { createPageData, type PageData } from "./pageData";
import { isPledgeReady } from "./pledgeReady";
import { boostEnabledFor } from "@/lib/nomination/boostEnabled";
import {
  DEFAULT_ACTIVITY_FEED_SPEED,
  defaultVisibilityFor,
  isSectionVisible,
  resolveNominationSections,
  resolvedSubtitleFor,
  resolvedTitleFor,
  type NominationPageSection,
  type NominationSectionId,
} from "@/lib/nomination/sections";
import { resolveNominationCategories } from "@/constants/categories";
import { resolveDisplayTaxonomy, type TaxonomyChip } from "@/constants/taxonomyDisplay";
import type { SearchParams } from "@/app/_shared/lib/urlState";
import type { FlowContext } from "@/app/_shared/lib/flow";
import { buildFlowHrefs } from "./flowHrefs";
import { loadPledgeSavingEnabled, resolveNomineeSlug } from "./loaders";
import type { NominationCore } from "./types";

/**
 * EVERY PAGE-LEVEL DECISION, MADE ONCE, FROM THE READ THAT ANSWERS IT (docs/playbooks/page.md §2).
 *
 * Two models, both request-free (route params and cached reads, never identity, cookies, headers,
 * the device or the query string), so a region that renders from one lands in the saved page:
 * - the ENTITY model, built synchronously from `core` (`loadNominationEntityModel`): what the hero,
 *   the breadcrumbs and the pulse's frame render, so they stream as soon as `core` answers;
 * - the PAGE model, the entity model plus the one decision that needs further reads, `pledgeReady`
 *   (`loadPledgeReady`: the cause and the saving switch), for the regions that show pledging.
 * The holes that need the viewer, the live counts or the URL's state extend the page model (`liveModel.ts`).
 */
export interface NominationEntityModel {
  core: NominationCore;
  /** The cached reads (`_lib/pageData.ts`) — `await model.data.sections()`. */
  data: PageData;
  /** `page_config.hidden`: only an admin or the show's manager may see this page, so every
   *  region renders behind a viewer check and nothing of it reaches a saved page. */
  hidden: boolean;
  sections: NominationPageSection[];
  visible: (id: NominationSectionId) => boolean;
  titleFor: (id: NominationSectionId) => string | undefined;
  subtitleFor: (id: NominationSectionId) => string | undefined;

  nomineeName: string;
  podcastName: string;
  /** The nominee's X handle without "@", when they have one. */
  xHandle: string | null;
  /** Slug-first key the favorite/API routes accept (X-less nominees work). */
  nomineeIdentifier: string;
  /** The canonical URL path for this nomination. */
  canonicalHref: string;
  /** This route's own path — what Server Actions revalidate and flows return to. */
  pagePath: string;
  /** The route's own params (podcast slug, nominee slug): what a section's Server Action is bound to. */
  routeParams: { slug: string; xHandle: string };
  /** The deployment's site URL (`SITE_URL`), never the Host header. */
  origin: string;
  shareUrl: string;
  /** The URL state a section renders: always the default here (`{}`), so a cached section renders
   *  its default tab and page; `SwapRegion` applies a URL that names another state on hydration.
   *  The live model carries the request's. */
  searchParams: SearchParams;

  /** `boostEnabledFor(page_config)` + a resolvable pair — `boostEnabledForPage`. */
  boostReady: boolean;
  /** What a link into the nominate flow is built from (`flowHrefOf`); the vote kinds also need `pledgeReady` (the page model's `flowCtx`). */
  flowInput: { podcastSlug: string | null; guestSlug: string | null; returnTo: string };
  taxonomy: TaxonomyChip[];
  feedSpeed: number;
  /** First vote's date, "Month D, YYYY" (the page's "created on" line). */
  createdOn: string | null;
}

/**
 * The entity model plus the pledging decision, which needs two more reads (the cause, the saving
 * switch) where pledging could show. A region that renders nothing of pledging takes the entity model
 * (`loadNominationEntityModel`) and so never waits for them.
 */
export interface NominationPageModel extends NominationEntityModel {
  /** The pledging UI is on for this deployment AND the show takes pledges AND the nominee has a
   *  profile id AND the nomination resolves a cause AND saving is switched on (`isPledgeReady`). */
  pledgeReady: boolean;
  flowCtx: FlowContext;
}

const DEFAULT_URL_STATE: SearchParams = Object.freeze({}) as SearchParams;

type RouteParams = { slug: string; xHandle: string };

/** Every decision the page makes from `core` alone. */
export function buildNominationEntityModel({ core, routeParams }: { core: NominationCore; routeParams: RouteParams }): NominationEntityModel {
  const { podcast, nominee, resolvedNominee, pageConfig, metadataRow } = core;
  const sections = resolveNominationSections(pageConfig?.sections);
  const visible = (id: NominationSectionId) => isSectionVisible(sections, id, defaultVisibilityFor(id));

  const xHandle = resolvedNominee.x_handle?.replace(/^@/, "") || nominee?.x_handle?.replace(/^@/, "") || null;
  const nomineeProfileId = resolvedNominee.id ?? nominee?.id ?? null;
  const canonicalHref = `/podcasts/${podcast.slug}/guests/${resolvedNominee.slug ?? routeParams.xHandle}`;
  const pagePath = `/podcasts/${routeParams.slug}/guests/${routeParams.xHandle}`;
  const origin = SITE_URL;
  const boostReady = Boolean(podcast.id && (nomineeProfileId || xHandle) && boostEnabledFor(podcast.page_config));

  return {
    core,
    data: createPageData({ podcastSlug: routeParams.slug, nomineeSlug: routeParams.xHandle }),
    hidden: pageConfig?.hidden === true,
    sections,
    visible,
    titleFor: (id) => resolvedTitleFor(sections, id),
    subtitleFor: (id) => resolvedSubtitleFor(sections, id),
    nomineeName: generateDisplayName(nominee),
    podcastName: podcast.name ?? "",
    xHandle,
    nomineeIdentifier: resolvedNominee.slug || xHandle || "",
    canonicalHref,
    pagePath,
    routeParams,
    origin,
    shareUrl: `${origin}${canonicalHref}`,
    searchParams: DEFAULT_URL_STATE,
    boostReady,
    flowInput: { podcastSlug: podcast.slug ?? null, guestSlug: resolvedNominee.slug ?? nominee?.slug ?? null, returnTo: pagePath },
    taxonomy: resolveDisplayTaxonomy(
      resolveNominationCategories(podcast.categories ?? [], nominee?.categories ?? []),
      metadataRow?.tags ?? [],
    ),
    feedSpeed: pageConfig?.activity_feed_speed ?? DEFAULT_ACTIVITY_FEED_SPEED,
    createdOn: core.nomination?.first_vote_at
      ? new Date(core.nomination.first_vote_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
      : null,
  };
}

/** The entity model with the pledging decision: `pledgeReady` and the flow links that follow from it. */
function withPledging(entity: NominationEntityModel, pledgeReady: boolean): NominationPageModel {
  const { podcast, nominee, resolvedNominee } = entity.core;
  const flowCtx: FlowContext = {
    speaker: {
      id: nominee?.id ?? resolvedNominee.id ?? undefined,
      slug: resolvedNominee.slug ?? nominee?.slug ?? undefined,
      x_handle: entity.xHandle ?? undefined,
      first_name: nominee?.first_name ?? undefined,
      last_name: nominee?.last_name ?? undefined,
      image_url: nominee?.image_url ?? undefined,
    } as FlowContext["speaker"],
    podcast: {
      id: podcast.id,
      name: podcast.name ?? undefined,
      slug: podcast.slug ?? undefined,
      image_url: podcast.image_url ?? undefined,
    },
    inviteCode: null,
    pledgeReady,
    flowHrefs: buildFlowHrefs({ ...entity.flowInput, pledgeReady }),
  };
  return { ...entity, pledgeReady, flowCtx };
}

type ModelResult<M> =
  /** Unknown handle, unknown slug or no nomination: a 404. */
  | { kind: "missing" }
  /** `segment` is the URL's own `[xHandle]` (a legacy handle URL differs from the slug). */
  | { kind: "ok"; model: M; segment: string };

export type EntityModelResult = ModelResult<NominationEntityModel>;
export type PageModelResult = ModelResult<NominationPageModel>;

/**
 * The entity model for a URL: `core` and nothing else, so a region that renders from it (the hero,
 * the breadcrumbs, the pulse's frame) streams as soon as `core` answers. `cache()`: one per request.
 */
export const loadNominationEntityModel = cache(async (podcastSlug: string, segment: string): Promise<EntityModelResult> => {
  const nomineeSlug = await resolveNomineeSlug(podcastSlug, segment);
  if (!nomineeSlug) return { kind: "missing" };
  const core = await createPageData({ podcastSlug, nomineeSlug }).core();
  if (!core) return { kind: "missing" };
  return { kind: "ok", model: buildNominationEntityModel({ core, routeParams: { slug: podcastSlug, xHandle: nomineeSlug } }), segment };
});

/**
 * `pledgeReady` for a URL: the entity read's switches plus the cause and the saving switch, read only
 * where pledging could show at all (other pages pay no extra wait). Its own helper, awaited only by
 * the regions that show pledging (docs/playbooks/page.md §2). `cache()`: one per request.
 */
export const loadPledgeReady = cache(async (podcastSlug: string, segment: string): Promise<boolean> => {
  const result = await loadNominationEntityModel(podcastSlug, segment);
  if (result.kind !== "ok") return false;
  const { model } = result;
  if (!isPledgingUiHost(DEPLOYMENT_HOSTNAME) || !model.core.pledgeEnabled) return false;
  const [beneficiary, savingEnabled] = await Promise.all([model.data.beneficiary(), loadPledgeSavingEnabled()]);
  const { podcast, nominee, resolvedNominee } = model.core;
  return isPledgeReady({
    hostname: DEPLOYMENT_HOSTNAME,
    pledgeEnabled: model.core.pledgeEnabled,
    podcastId: podcast.id,
    nomineeProfileId: resolvedNominee.id ?? nominee?.id ?? null,
    hasPledgeCause: Boolean(beneficiary),
    savingEnabled,
  });
});

/**
 * The entity model with the pledging decision (`loadPledgeReady`): for the regions that render
 * something of pledging (the nav's pill and button, the sections' swap targets, the click host, the
 * live and viewer holes). `cache()`: one per request.
 */
export const loadNominationPageModel = cache(async (podcastSlug: string, segment: string): Promise<PageModelResult> => {
  const [result, pledgeReady] = await Promise.all([loadNominationEntityModel(podcastSlug, segment), loadPledgeReady(podcastSlug, segment)]);
  if (result.kind !== "ok") return result;
  return { kind: "ok", model: withPledging(result.model, pledgeReady), segment: result.segment };
});
