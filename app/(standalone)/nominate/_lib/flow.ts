import { cache } from "react";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { resolveEntry, type FlowEntry, type Step } from "@/lib/nominate/logic";
import { withPledgeOffer } from "@/lib/nominate/journeyPledge";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { loadShow, loadSpeaker, webSpeaker } from "./data";
import { loadJourneyPledgeOffer } from "./pledgeReads";
import { entryOf, flowHref, legacyStepHref, parseFlowUrl, railModel, resolveStep, type FlowUrlState, type RailFacts, type RouteStep } from "./state";

export type SearchParams = Record<string, string | string[] | undefined>;

/** Everything a step decides from its URL, computed once per request (`resolveFlow`). */
export interface FlowModel {
  /** The URL's state with the pair it could resolve; `step` is the step on screen. */
  state: FlowUrlState;
  /** The entry the pair can honour, with the server's pledge offer (C1). */
  entry: FlowEntry;
  step: RouteStep;
  speaker: LiveSpeaker | null;
  show: LiveShow | null;
  rail: Step[];
  /** A locked entry (anything but the journey) has no picker behind it. */
  locked: boolean;
  /** Furthest rail index the fan can return to, and where a locked entry opened. */
  reachedIndex: number;
  entryRailIndex: number;
  /** The deployment's host, which answers the pledging-UI gate on the server. */
  hostname: string | null;
  /** What the layout's rail needs from the server (`FlowRail`). */
  railFacts: RailFacts;
}

const isJourney = (entry: FlowEntry) => entry.kind === "nominate" || entry.kind === "quick" || entry.kind === "voted";

export type FlowResolution = { kind: "ok"; model: FlowModel } | { kind: "redirect"; href: string; railFacts: RailFacts };

/** A request's query as one string, keys sorted: the key `resolveFlow` is cached under. */
export async function queryOf(searchParams: Promise<SearchParams> | SearchParams): Promise<string> {
  const params = await searchParams;
  const q = new URLSearchParams();
  for (const key of Object.keys(params ?? {}).sort()) {
    const value = params[key];
    for (const v of Array.isArray(value) ? value : value === undefined ? [] : [value]) q.append(key, v);
  }
  return q.toString();
}

/**
 * THE STEP'S MODEL, from the route and its query only (no session: the viewer comes from the
 * page's viewer action). An unknown slug opens that side empty rather than erroring; a URL whose
 * state belongs on another step (a legacy `?step=`, a pair that cannot carry the entry, the
 * step after the vote on a pair that offers a pledge) answers with that step's href.
 */
export const resolveFlow = cache(async (route: RouteStep, query: string): Promise<FlowResolution> => {
  const params = new URLSearchParams(query);
  const legacy = route === "vote" ? legacyStepHref(params) : null;
  const requested = parseFlowUrl(params, route);
  // The pledging-UI flag is passed as on: a bare pledge entry is refused inside the pledge
  // island, which reads it. VOTE · PLEDGE · SHAPE · RALLY (C1): the server's offer decides the rail.
  // The offer is keyed by the URL's slugs, so its reads run beside the pair's, not after them.
  const hostname = DEPLOYMENT_HOSTNAME;
  const offerRead =
    isJourney(entryOf(requested)) && requested.podcast && requested.guest && !requested.web
      ? loadJourneyPledgeOffer(requested.podcast, requested.guest, hostname)
      : false;
  const [speaker, show, offered] = await Promise.all([
    requested.web ? webSpeaker(requested.web) : requested.guest ? loadSpeaker(requested.guest) : null,
    requested.podcast ? loadShow(requested.podcast) : null,
    offerRead,
  ]);
  const state: FlowUrlState = {
    ...requested,
    guest: speaker && !requested.web ? requested.guest : null,
    web: speaker && requested.web ? requested.web : null,
    podcast: show ? requested.podcast : null,
  };

  const askedEntry = entryOf(state);
  // A slug that resolved nothing opens that side empty, and an empty side offers nothing.
  const offer = Boolean(isJourney(askedEntry) && speaker && show && offered);
  const entry = resolveEntry(withPledgeOffer(askedEntry, offer), speaker, show, true);
  // The rail's facts hold on every step of this entry and pair, so a redirect publishes them too.
  const railFacts: RailFacts = { entry, guest: state.guest, web: state.web, podcast: state.podcast };
  if (legacy) return { kind: "redirect", href: legacy, railFacts };
  const step = resolveStep(state, entry);
  if (step !== route) return { kind: "redirect", href: flowHref({ ...state, step, door: false }), railFacts };

  const { rail, locked, entryRailIndex, reachedIndex } = railModel(entry, state, step);

  return { kind: "ok", model: { state, entry, step, speaker, show, rail, locked, reachedIndex, entryRailIndex, hostname, railFacts } };
});
