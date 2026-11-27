import { cache } from "react";
import { connection } from "next/server";
import type { SessionViewer } from "@/app/_shared/lib/viewer/session";
import type { SearchParams } from "@/app/_shared/lib/urlState";
import { createLiveData, type LiveData, type PageData } from "./pageData";
import { startPageReads } from "./firstWave";
import { loadNominationActivity, loadNominationLive, loadNominationViewer, resolveNomineeSlug } from "./loaders";
import { loadNominationEntityModel, loadNominationPageModel, loadPledgeReady, type NominationEntityModel, type NominationPageModel } from "./pageModel";
import { seesHiddenPage } from "./loadNominationPage";
import type { NominationCore, NominationViewer } from "./types";

/**
 * THE MODEL FOR A LIVE OR VIEWER HOLE: the shared, request-free model plus what only the request
 * knows. Built inside a hole's own boundary (or a Server Action), never above one. Two sizes, as the
 * page model has (docs/playbooks/page.md §2, "Each boundary awaits only what it renders"):
 *
 * - `NominationLiveEntityModel` (`loadLiveEntityModel`): on the entity model (`core` alone), for a
 *   hole that renders nothing of pledging (the pulse). Its pledge parts wait for `loadPledgeReady`
 *   themselves, so only a hole that awaits one of them waits for that decision.
 * - `NominationLiveModel` (`loadLiveModel`): on the page model (`pledgeReady`, `flowCtx`), for the
 *   holes that render them (the vote card, the banner, the Hub, the click host).
 *
 * Either way:
 *
 * - `connection()` FIRST: no uncached read starts before the request is known, so none starts
 *   (and is aborted) during a saved-page render.
 * - The viewer is never read here: the signed-out version has none (`viewer` null); the
 *   page's viewer holes and the section actions pass the session they read (CLAUDE.md §3 rule 5).
 * - NOTHING LIVE IS AWAITED HERE. `data` holds the live parts as getters over the promises the
 *   request's first wave started (`startLiveReads`, by the route's slugs): the live statement's parts
 *   (the counts, `tally()`; the supporter lists; the boards; the pledge activity), the activity feed
 *   and the viewer's bundle. Each hole awaits only the parts it renders, so a hole that shows no live
 *   part (the mobile vote bar, the click host, the viewer's share link, bolt and star) streams as soon
 *   as its model does, and a slower part holds only the holes that render it.
 * - The live counts are `data.tally()`, never `core`: the live model's `core` has no counts (the saved
 *   page's would be stale), so a count line cannot read the wrong one.
 * - `data`: the cached reads plus the live ones; `sections` carries the supporter lists read per
 *   request (the rest of the bundle is the content tier's).
 * - The request's `searchParams` (list state the hole renders from the URL).
 *
 * A hidden page yields `null` for everyone but an admin or the show's manager.
 */
export interface NominationLiveEntityModel extends Omit<NominationEntityModel, "core" | "data"> {
  /** The cached `core` without its counts, which a live hole reads as they are now (`data.tally()`). */
  core: LiveCore;
  data: Omit<PageData, "sections"> & LiveData;
  isSignedIn: boolean;
  /** The verified viewer (identity cookie, read by an action), for the viewer-scoped reads. */
  viewerProfileId: string | null;
  /** `?promo=1` — the sponsor pitch mode. */
  promo: boolean;
}

/** The live model with the pledging decision (`pledgeReady`, `flowCtx`): `loadLiveModel`. */
export interface NominationLiveModel extends NominationLiveEntityModel, Pick<NominationPageModel, "pledgeReady" | "flowCtx"> {}

/** `core` as a live hole reads it: its counts are the saved page's, so a live hole reads `data.tally()`. */
export type LiveCore = Omit<NominationCore, "signatureCount" | "pledgeStats">;

/** May this viewer see a hidden page? An admin, or a manager of its podcast. A hidden page is a
 *  404 for every render until an authorized viewer's preview action renders it. */
export const seesHiddenNomination = cache(async (podcastId: string, viewer: SessionViewer | null): Promise<boolean> => {
  if (!viewer?.identity) return false;
  return seesHiddenPage(viewer.isAdmin, viewer.identity.email ?? null, async () => podcastId);
});

/** The live entity model from the entity model; `pledgeReady` gates the pledge parts (a promise: only they wait for it). */
export async function toLiveEntityModel(
  model: NominationEntityModel,
  searchParams: SearchParams,
  viewer: SessionViewer | null,
  pledgeReady: boolean | Promise<boolean>,
): Promise<NominationLiveEntityModel | null> {
  // Request time only: a saved-page render would abort a live read it started.
  await connection();
  if (model.hidden && !(await seesHiddenNomination(model.core.podcast.id, viewer))) return null;
  const identity = viewer?.identity ?? null;
  const live = createLiveData({ podcastSlug: model.routeParams.slug, nomineeSlug: model.routeParams.xHandle }, model.core, {
    profileId: identity?.profile_id ?? null,
    email: identity?.email ?? null,
  }, pledgeReady);
  const promoParam = searchParams.promo;
  return {
    ...model,
    data: { ...model.data, ...live },
    searchParams,
    isSignedIn: !!identity,
    viewerProfileId: identity?.profile_id ?? null,
    promo: promoParam === "1" || promoParam === "true",
  };
}

/** The live model from the page model (a Server Action's, `requestModel.ts`, or a hole's). */
export async function toLiveModel(
  model: NominationPageModel,
  searchParams: SearchParams,
  viewer: SessionViewer | null,
): Promise<NominationLiveModel | null> {
  const live = await toLiveEntityModel(model, searchParams, viewer, model.pledgeReady);
  return live && { ...live, pledgeReady: model.pledgeReady, flowCtx: model.flowCtx };
}

type RouteParams = { slug: string; xHandle: string };

/**
 * Starts the live and viewer holes' reads before any hole awaits its model, and before `core`: the live
 * bundle (the counts, the supporter lists, both boards, the pledge totals and activity: ONE statement,
 * whose parts the holes await apart, `createLiveData`), the activity feed and, for a signed-in viewer,
 * the viewer bundle. Each is
 * keyed by the route's slugs (the statements resolve the pair), `cache()`d on the primitives the holes
 * pass, so the holes get these same promises: one wave with the page's cached reads (`startPageReads`).
 */
const startLiveReads = cache((podcastSlug: string, nomineeSlug: string, profileId: string | null, email: string | null): void => {
  const start = (read: () => Promise<unknown>) => void read().catch(() => {});
  start(() => loadNominationLive(podcastSlug, nomineeSlug));
  start(() => loadNominationActivity(podcastSlug, nomineeSlug));
  if (profileId && email) start(() => loadNominationViewer(podcastSlug, nomineeSlug, profileId, email));
});

/**
 * Every read a hole's render needs, started at once by the route's slugs (the page's cached ones and
 * the live and viewer ones), before the hole awaits its model. Request time only: call after
 * `connection()` or inside a viewer hole.
 */
export async function startNominationReads(slug: string, xHandle: string, viewer: SessionViewer | null): Promise<void> {
  const nomineeSlug = await resolveNomineeSlug(slug, xHandle);
  if (!nomineeSlug) return;
  startPageReads(slug, nomineeSlug);
  startLiveReads(slug, nomineeSlug, viewer?.identity?.profile_id ?? null, viewer?.identity?.email ?? null);
}

/** The route's slugs and query, with every read of the request started (live ones keyed by the slugs: no wait for `core`). */
async function liveRequest(params: Promise<RouteParams>, searchParams: Promise<SearchParams>, viewer: SessionViewer | null) {
  const [{ slug, xHandle }, query] = await Promise.all([params, searchParams]);
  // Request time only (as `toLiveEntityModel`): a saved-page render would abort the reads.
  await connection();
  await startNominationReads(slug, xHandle, viewer);
  return { slug, xHandle, query };
}

/**
 * A hole's model, from the page's own `params` / `searchParams` promises (the same objects for
 * every hole in a render, so `cache()` builds it once) and the viewer a viewer hole or an action passes (null
 * otherwise). `null` for a missing pair or a hidden page this viewer may not see. It waits for the page
 * model (`core` and `pledgeReady`), never for a live read.
 */
export const loadLiveModel = cache(
  async (params: Promise<RouteParams>, searchParams: Promise<SearchParams>, viewer: SessionViewer | null): Promise<NominationLiveModel | null> => {
    const { slug, xHandle, query } = await liveRequest(params, searchParams, viewer);
    const result = await loadNominationPageModel(slug, xHandle);
    if (result.kind !== "ok") return null;
    return toLiveModel(result.model, query, viewer);
  },
);

/** As `loadLiveModel`, on the entity model (`core` alone): for a hole that renders nothing of pledging. */
export const loadLiveEntityModel = cache(
  async (params: Promise<RouteParams>, searchParams: Promise<SearchParams>, viewer: SessionViewer | null): Promise<NominationLiveEntityModel | null> => {
    const { slug, xHandle, query } = await liveRequest(params, searchParams, viewer);
    const result = await loadNominationEntityModel(slug, xHandle);
    if (result.kind !== "ok") return null;
    return toLiveEntityModel(result.model, query, viewer, loadPledgeReady(slug, xHandle));
  },
);

export type { NominationViewer };
