"use server";

import { z } from "zod";
import { guard, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import {
  readCatalystsSwap,
  readShapeSwap,
  readSupportersSwap,
  readUpdatesSwap,
  readVoteCardSwap,
  readVoicesSwap,
  resolveSectionVisibility,
  type PairGate,
} from "@/services/nominations";
import { NOMINATION_PAGE_LIMITS } from "@/lib/nomination/pageLimits";
import { SECTION_VISIBILITY_DEFAULTS } from "@/lib/nomination/sections";
import type { Topic } from "@/interfaces/podcast";
import { readSessionViewer } from "@/app/_shared/lib/viewer/session";
import { VoicesBody, parseVoicesState, withEmbeds } from "@/app/_shared/sections/voices";
import { ShapeSectionBody, parseShapeState, shapeQueries, shapeReadOf, shapeRpcSortOf, shapeTotalsOf } from "@/app/_shared/sections/shape";
import { SupportersBody, type SupportersSources, type SupportersTab } from "../_components/sections/SupportersSection";
import { VOICES_DISPLAY, VOICES_PAGE_SIZE, voicesSwapSubject } from "../_components/sections/VoicesSection";
import { shapeSubjectOf, shapeSwapProps } from "../_components/sections/ShapeSection";
import { CatalystsBody, CATALYSTS_MAX_PAGE, CATALYSTS_PAGE_SIZE } from "../_components/sections/CatalystsSection";
import { UpdatesBody, UPDATES_MAX_PAGE, updatesVisibleFor } from "../_components/sections/UpdatesSection";
import { VoteCardSupportersList } from "../_components/rail/VoteCardSupporters";
import { NO_BOOSTS, normalizeVideo, toSignaturesPage } from "./loaders";
import { seesHiddenNomination } from "./liveModel";
import { parseRailSort } from "./railSupporters";
import { actionSwapView, SwapTargetSchema, type SwapTarget, type SwapView } from "./swapView";
import type { NominationSections } from "./types";

/**
 * THE SECTION BODIES' SERVER ACTIONS: what `SwapRegion` calls for a new tab, sort or page. Each is
 * `guard` (a per-IP limit, the bound target and the state string) → ONE statement through
 * `services/nominations/swaps.ts` by the page's ids: the state's rows (the owning service's builder,
 * the one the page's first paint read) beside the pair's gate → the section's own server body for
 * that state, rendered from those rows, returned as RSC. No slug lookup, no page model, no bundle.
 *
 * The state and the bound target come from the client, so each action parses and clamps the state
 * and re-decides from the gate what guards data: a pair with no nomination, or a hidden one this
 * viewer may not see (the session is read only then), renders nothing; the money switches and the
 * section switches are the database's (`swapView.ts`). Null for bad input, a refused or failed
 * request, or a missing / hidden nomination: the region keeps its body.
 */

type State = Record<string, unknown>;

const SWAP = {
  schema: z.object({ target: SwapTargetSchema, state: z.string().max(2000) }),
  limit: { key: "nomination-section-swap", max: 120 },
};

/** The state string a swap asks for, parsed; null when it is not JSON. */
function stateOf(raw: string): State | null {
  try {
    return JSON.parse(raw) ?? {};
  } catch {
    return null;
  }
}

/**
 * A swap's verdict from the gate its own statement read: no nomination for the pair, or a hidden one
 * this viewer may not see (the session is read only then), renders nothing; otherwise the body's view.
 */
async function decide(target: SwapTarget, gate: PairGate | null): Promise<SwapView | null> {
  if (!gate) return null;
  if (gate.hidden && !(await seesHiddenNomination(target.podcastId, await readSessionViewer()))) return null;
  return actionSwapView(target, gate);
}

const idsOf = (t: SwapTarget) => ({ podcastId: t.podcastId, nomineeProfileId: t.nomineeProfileId });

/** A refused or failed swap renders nothing (the region keeps its body); anything unexpected is reported. */
function nothing(error: unknown): null {
  toEnvelope(error);
  return null;
}

const oneOf = <T,>(values: readonly T[], value: unknown, fallback: T): T =>
  values.includes(value as T) ? (value as T) : fallback;
const intIn = (value: unknown, max: number) => Math.min(max, Math.max(1, Math.floor(Number(value)) || 1));

const SUPPORTERS_TABS: readonly SupportersTab[] = ["all", "featured", "boosting", "pledging", "comments", "media"];
const SUPPORTERS_PAGE = NOMINATION_PAGE_LIMITS.signatures;

/**
 * Supporters' tab / Show more: All and Featured (the tab bar), the videos and the active tab's own
 * source, ONE statement (`readSupportersSwap`); the body renders from them as from the page's reads.
 */
export async function loadSupportersBody(target: SwapTarget, state: string) {
  try {
    const { input } = await guard({ target, state }, SWAP);
    const s = stateOf(input.state);
    if (!s) return null;
    const tab = oneOf<SupportersTab | null>(SUPPORTERS_TABS, s.tab, null);
    const page = intIn(s.page, 50);
    const { data } = await callService(readSupportersSwap, {
      ids: idsOf(input.target),
      tab,
      shown: SUPPORTERS_PAGE * page,
      pledges: input.target.pledgeReady,
      limits: { first: SUPPORTERS_PAGE, videos: NOMINATION_PAGE_LIMITS.featuredVideos, boosts: NOMINATION_PAGE_LIMITS.boostList, pledgeBoard: NOMINATION_PAGE_LIMITS.pledgeBoard },
    });
    const view = await decide(input.target, data.gate);
    if (!view || !data.gate) return null;
    const swap = data.data;
    // The page's Featured Videos come from its sections bundle, which reads them only where the section shows.
    const showVideos = resolveSectionVisibility(SECTION_VISIBILITY_DEFAULTS, data.gate.pageConfig).featured_videos === true;
    const sections: NominationSections = {
      topics: [],
      questions: [],
      totalTopics: 0,
      totalQuestions: 0,
      signatures: swap.all.rows,
      featuredSignatures: swap.featured.rows,
      totalSignatures: swap.all.total,
      totalFeaturedSignatures: swap.featured.total,
      videos: showVideos ? swap.videos.map(normalizeVideo) : [],
    };
    const lists = { all: swap.all, featured: swap.featured, comments: swap.comments };
    const sources: SupportersSources = {
      sections: () => Promise.resolve(sections),
      boosting: () => Promise.resolve(swap.boosting ?? NO_BOOSTS),
      pledging: () => Promise.resolve(view.pledgeReady && swap.pledging ? { board: swap.pledging.board } : null),
      comments: () => Promise.resolve(toSignaturesPage(swap.comments ?? { rows: [], total: 0 }, SUPPORTERS_PAGE)),
      slice: (filter, limit) => {
        const list = lists[filter];
        return list ? Promise.resolve(toSignaturesPage({ rows: list.rows.slice(0, limit), total: list.total }, limit)) : null;
      },
      pledgeStats: () => Promise.resolve(swap.pledgeStats),
    };
    return await SupportersBody({ ready: view, sources, tab, page });
  } catch (error) {
    return nothing(error);
  }
}

/** What People Are Saying's tab / Show more: page N's rows, media first, ONE statement (`readVoicesSwap`), then the embeds of its media. */
export async function loadVoicesBody(target: SwapTarget, state: string) {
  try {
    const { input } = await guard({ target, state }, SWAP);
    const s = stateOf(input.state);
    if (!s) return null;
    const voices = parseVoicesState(s);
    const { data } = await callService(readVoicesSwap, { ids: idsOf(input.target), shown: voices.page * VOICES_PAGE_SIZE, linkList: voices.tab === "others" });
    const view = await decide(input.target, data.gate);
    if (!view) return null;
    const page = await withEmbeds(data.data);
    const url = { pagePath: view.pagePath, searchParams: view.searchParams };
    return await VoicesBody({ subject: voicesSwapSubject(view), url, sectionId: "voices", ...voices, pageSize: VOICES_PAGE_SIZE, logPage: "nomination", display: VOICES_DISPLAY, data: page });
  } catch (error) {
    return nothing(error);
  }
}

/** Shape's tab / count / sort: the rows and tab counts with the viewer's upvotes, ONE statement (`readShapeSwap`). */
export async function loadShapeBody(target: SwapTarget, state: string) {
  try {
    const { input } = await guard({ target, state }, SWAP);
    const s = stateOf(input.state);
    if (!s) return null;
    const shape = parseShapeState(s);
    const viewerProfileId = (await readSessionViewer()).identity?.profile_id ?? null;
    const { type, limit } = shapeReadOf(shape.tab, shape.count);
    const queries = shapeQueries(shapeSubjectOf(input.target), type, shapeRpcSortOf(shape.sort), limit, viewerProfileId);
    const { data } = await callService(readShapeSwap, { ids: idsOf(input.target), ...queries });
    const view = await decide(input.target, data.gate);
    if (!view) return null;
    const rows = { rows: data.data.rows as unknown as Topic[], totals: shapeTotalsOf(data.data.counts) };
    return await ShapeSectionBody({ ...shapeSwapProps(input.target, view, viewerProfileId), ...shape, data: rows });
  } catch (error) {
    return nothing(error);
  }
}

/** Key Catalysts' Show more / Show less: page N's N·12 cards, ONE statement (`readCatalystsSwap`). */
export async function loadCatalystsBody(target: SwapTarget, state: string) {
  try {
    const { input } = await guard({ target, state }, SWAP);
    const s = stateOf(input.state);
    if (!s) return null;
    const page = intIn(s.page, CATALYSTS_MAX_PAGE);
    const { data } = await callService(readCatalystsSwap, { ids: idsOf(input.target), limit: page * CATALYSTS_PAGE_SIZE });
    const view = await decide(input.target, data.gate);
    return view ? CatalystsBody({ view, page, data: data.data }) : null;
  } catch (error) {
    return nothing(error);
  }
}

/** Updates' Show more / Show less: page N's newest 2 + 5·(N-1), ONE statement (`readUpdatesSwap`). */
export async function loadUpdatesBody(target: SwapTarget, state: string) {
  try {
    const { input } = await guard({ target, state }, SWAP);
    const s = stateOf(input.state);
    if (!s) return null;
    const page = intIn(s.page, UPDATES_MAX_PAGE);
    const { data } = await callService(readUpdatesSwap, { ids: idsOf(input.target), limit: updatesVisibleFor(page) });
    return (await decide(input.target, data.gate)) ? UpdatesBody({ page, data: data.data }) : null;
  } catch (error) {
    return nothing(error);
  }
}

/** The vote card's supporters list for another order (Recent votes / Top boosters / Top backers): ONE statement (`readVoteCardSwap`). */
export async function loadVoteCardSupportersBody(target: SwapTarget, state: string) {
  try {
    const { input } = await guard({ target, state }, SWAP);
    const s = stateOf(input.state);
    if (!s) return null;
    const { data } = await callService(readVoteCardSwap, {
      ids: idsOf(input.target),
      pledges: input.target.pledgeReady,
      limits: { first: SUPPORTERS_PAGE, boosts: NOMINATION_PAGE_LIMITS.boostList, pledgeBoard: NOMINATION_PAGE_LIMITS.pledgeBoard },
    });
    const view = await decide(input.target, data.gate);
    if (!view) return null;
    const { all, boosting, pledging } = data.data;
    return VoteCardSupportersList({
      sort: parseRailSort(s.sort, view.pledgeReady),
      pledgingOn: view.pledgeReady,
      total: all.total,
      sources: { signatures: all.rows, boosts: boosting.boosts, board: view.pledgeReady ? (pledging?.board ?? []) : [] },
    });
  } catch (error) {
    return nothing(error);
  }
}
