"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  CATALYST_RESEARCH_POLL_INTERVAL_MS,
  CATALYST_RESEARCH_POLL_WINDOW_MS,
  type CatalystResearchTriggerStatus,
} from "@/constants/catalystResearch";
import { catalystPairFor, catalystPairKey, pairOfKey, taggableCatalysts, type CatalystPair, type LiveShow, type LiveSpeaker, type TagCatalyst } from "@/lib/nominate/liveData";
import { isWebSpeaker } from "@/lib/nominate/logic";
import { loadPairCatalystsAction, requestCatalystResearchAction } from "./catalystActions";

/**
 * On-demand catalyst research for a share step: ask once per pairing per mount, then re-read the
 * nomination's catalysts every few seconds while the run lasts (`catalystActions.ts`; same trigger
 * rule, poll interval and window as before). The catalysts start from the server's read (`initial`)
 * and are only re-read while research runs.
 * See docs/features/nominations-discovery/architecture-catalyst-research.md.
 */

/** Ask for research. Best-effort: any failure reads as null ("no new pills"). */
export async function requestCatalystResearch(pair: CatalystPair): Promise<CatalystResearchTriggerStatus | null> {
  const reply = await requestCatalystResearchAction(pair).catch(() => null);
  return reply?.success ? reply.data.status : null;
}

/** The pairing's catalyst pair, or null for a web pick (no nomination exists to research). */
export function pairCatalystRef(speaker: LiveSpeaker | null, show: LiveShow | null): CatalystPair | null {
  return speaker && show?.id && !isWebSpeaker(speaker) ? catalystPairFor(show.id, speaker.slug) : null;
}

/**
 * Ask the server to research catalysts for this pairing, once per pairing per mount.
 * Returns the moment research started (for polling), or null when nothing is running.
 */
export function useCatalystResearch(speaker: LiveSpeaker | null, show: LiveShow | null, trigger: boolean): number | null {
  return useCatalystResearchAt(pairCatalystRef(speaker, show), trigger);
}

/** useCatalystResearch by pair, for surfaces that know a nomination by its ids. */
export function useCatalystResearchAt(pair: CatalystPair | null, trigger: boolean): number | null {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const firedFor = useRef<string | null>(null);
  const key = catalystPairKey(pair);

  useEffect(() => {
    if (!trigger || !key || firedFor.current === key) return;
    firedFor.current = key;
    setStartedAt(null);
    // Not cancelled on cleanup: the request was sent either way.
    void requestCatalystResearch(pairOfKey(key)).then((status) => {
      if (firedFor.current === key && (status === "claimed" || status === "running")) setStartedAt(Date.now());
    });
  }, [trigger, key]);

  // Stop polling after the window even if the run never reports back.
  useEffect(() => {
    if (startedAt === null) return;
    const t = setTimeout(() => setStartedAt(null), CATALYST_RESEARCH_POLL_WINDOW_MS);
    return () => clearTimeout(t);
  }, [startedAt]);

  return startedAt;
}

/** Re-read catalysts every few seconds while research runs; never otherwise. A null
 *  status (the claim just landed, the run row not read yet) counts as running. */
export function catalystsRefetchInterval(polling: boolean, researchStatus: string | null): number | false {
  return polling && (researchStatus ?? "running") === "running" ? CATALYST_RESEARCH_POLL_INTERVAL_MS : false;
}

export interface NominationCatalystsState {
  catalysts: TagCatalyst[];
  /** Research is running for this pairing: show the placeholder row. */
  researching: boolean;
}

interface CatalystsRead {
  key: string;
  catalysts: TagCatalyst[];
  status: string | null;
}

/**
 * The nomination's taggable catalysts: `initial` (the server's read) until research
 * starts, then re-read every 5 seconds until the server reports the run finished or
 * the window ends. The last read stays after polling stops.
 */
export function useCatalystsAt(pair: CatalystPair | null, researchStartedAt: number | null, initial: TagCatalyst[]): NominationCatalystsState {
  const polling = researchStartedAt !== null;
  const [read, setRead] = useState<CatalystsRead | null>(null);
  const key = catalystPairKey(pair);

  useEffect(() => {
    if (!key || researchStartedAt === null) return;
    const pair = pairOfKey(key);
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      let status: string | null = null;
      const reply = await loadPairCatalystsAction(pair).catch(() => null);
      // A failed read is not an answer: keep polling inside the window.
      if (reply?.success) {
        status = reply.data.researchStatus;
        if (live) setRead({ key, catalysts: taggableCatalysts(reply.data.catalysts), status });
      }
      const next = catalystsRefetchInterval(true, status);
      if (live && next !== false) timer = setTimeout(tick, next);
    };
    void tick();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [key, researchStartedAt]);

  const mine = read && read.key === key ? read : null;
  const catalysts = mine ? mine.catalysts : initial;
  const status = mine?.status ?? null;
  const researching = polling && (status === "running" || status === null);
  return useMemo(() => ({ catalysts, researching }), [catalysts, researching]);
}
