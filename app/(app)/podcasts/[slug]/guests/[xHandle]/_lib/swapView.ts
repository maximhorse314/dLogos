import { z } from "zod";
import { SITE_URL } from "@/lib/seo";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { isPledgingUiHost } from "@/lib/pledging/hostname";
import { boostEnabledFor } from "@/lib/nomination/boostEnabled";
import type { SearchParams } from "@/app/_shared/lib/urlState";
import type { MoneyFlagGates, NominationIds, PairGate } from "@/services/nominations";
import { nomineeKey } from "@/utils/nomineeIdentity";
import type { NominationPageModel } from "./pageModel";
import type { LiveCore } from "./liveModel";

/** What a target is bound from: the page model, or a live hole's (whose `core` has no counts). */
type TargetModel = Omit<NominationPageModel, "core" | "data"> & { core: LiveCore };

/**
 * WHAT A SECTION'S SERVER ACTION IS BOUND TO, AND WHAT ITS BODY RENDERS FROM.
 *
 * The page resolved the pair once (its core read); it binds each section's action to the pair's ids
 * and the few facts a body renders with (`SwapTarget`), so an action reads ONE statement (its list
 * beside the pair's gate, `services/nominations/swaps.ts`), never the page's bundles again and never a
 * slug lookup. The client could alter a bound value, so the action decides everything that guards
 * data again from the database in that statement: the pair has a nomination, the page is not hidden
 * (or the viewer may see it), the show's boost and pledging switches. The rest (slugs, the handle)
 * only shapes links and labels of the reply to that same client. `pledgeReady` is bound because part
 * of it (a resolvable cause, the saving switch) is not in the gate; the action can only narrow it
 * (`pledgeReady && the nomination's pledging switch && this deployment`).
 *
 * `SwapView` is the shape a section body renders from, built from the page model on first paint
 * (`pageSwapView`) and from the target plus the gate in an action (`actionSwapView`): one body, one
 * input, either way.
 */
export interface SwapTarget extends NominationIds {
  /** The route's own slugs (the podcast's, the nominee's): links and the share URL. */
  podcastSlug: string;
  nomineeSlug: string;
  /** The nominee's X handle as the core read it (may carry "@"), or null. */
  xHandle: string | null;
  pledgeReady: boolean;
}

const Slug = z.string().trim().min(1).max(200);
export const SwapTargetSchema = z.object({
  podcastId: z.string().uuid(),
  nomineeProfileId: z.string().uuid(),
  podcastSlug: Slug,
  nomineeSlug: Slug,
  xHandle: z.string().max(100).nullable(),
  pledgeReady: z.boolean(),
});

export interface SwapView {
  ids: NominationIds;
  podcastSlug: string;
  /** The nominee as the bundles key them. */
  resolvedNominee: { id: string; slug: string; x_handle: string | null };
  /** The X handle without "@", or null. */
  xHandle: string | null;
  nomineeCacheKey: string;
  shareUrl: string;
  /** What the body's links are built on: the route's path, no query (a swap renders its own state). */
  pagePath: string;
  searchParams: SearchParams;
  pledgeReady: boolean;
  boostReady: boolean;
  moneyFlagGates: MoneyFlagGates;
}

const NO_QUERY: SearchParams = Object.freeze({}) as SearchParams;

function view(t: SwapTarget, moneyFlagGates: MoneyFlagGates, pledgeReady: boolean, boostReady: boolean, searchParams: SearchParams): SwapView {
  const resolvedNominee = { id: t.nomineeProfileId, slug: t.nomineeSlug, x_handle: t.xHandle };
  const path = `/podcasts/${t.podcastSlug}/guests/${t.nomineeSlug}`;
  return {
    ids: { podcastId: t.podcastId, nomineeProfileId: t.nomineeProfileId },
    podcastSlug: t.podcastSlug,
    resolvedNominee,
    xHandle: t.xHandle?.replace(/^@/, "") || null,
    nomineeCacheKey: nomineeKey(resolvedNominee),
    shareUrl: `${SITE_URL}${path}`,
    pagePath: path,
    searchParams,
    pledgeReady,
    boostReady,
    moneyFlagGates,
  };
}

/** The target a section binds its action to; null for a nominee without a profile id (no list to swap). */
export function swapTarget(model: TargetModel): SwapTarget | null {
  const ids = model.core.ids;
  if (!ids) return null;
  return {
    ...ids,
    podcastSlug: model.routeParams.slug,
    nomineeSlug: model.routeParams.xHandle,
    xHandle: model.core.resolvedNominee.x_handle ?? null,
    pledgeReady: model.pledgeReady,
  };
}

/** First paint: the page model's own decisions. */
export function pageSwapView(model: TargetModel): SwapView | null {
  const target = swapTarget(model);
  return target ? view(target, model.core.moneyFlagGates, model.pledgeReady, model.boostReady, model.searchParams) : null;
}

/** In an action: the bound target, narrowed by the gate the action's statement read. */
export function actionSwapView(target: SwapTarget, gate: PairGate): SwapView {
  const pledgeReady = target.pledgeReady && gate.moneyFlagGates.pledged && isPledgingUiHost(DEPLOYMENT_HOSTNAME);
  const boostReady = boostEnabledFor(gate.podcastConfig as Parameters<typeof boostEnabledFor>[0]);
  return view(target, gate.moneyFlagGates, pledgeReady, boostReady, NO_QUERY);
}
