"use client";

import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { useViewer } from "@/app/_shared/islands/viewer/ViewerProvider";
import type { PollNumbers } from "../reads";
import { loadPollViewerVotes } from "../actions";

/**
 * The live numbers, handed to the cards: the current counts the page's live hole read
 * (`PublishPollNumbers`) and the viewer's own votes. On a poll's page those come from its viewer
 * hole, read on the server in the same response (`PublishViewerVotes`); on `/polls` (built at
 * deploy) from a Server Action, asked only when the hint says signed in (`PollViewerVotes`). The
 * cards render from the cached poll (as of the day's build); every card on the page reads its own
 * numbers from here, and hides its vote state from a signed-in visitor until `viewerKnown`.
 */

export type LiveNumbers = PollNumbers & {
  /** The viewer's own votes are known (signed out: none). Until then a card the hint says is a
   *  signed-in visitor's shows no vote state, so it never shows the signed-out one first. */
  viewerKnown: boolean;
};

let numbers: LiveNumbers | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePollNumbers(): LiveNumbers | null {
  return useSyncExternalStore(subscribe, () => numbers, () => null);
}

function publish(value: Partial<PollNumbers>, viewerKnown = false) {
  numbers = {
    counts: { ...numbers?.counts, ...value.counts },
    votes: { ...numbers?.votes, ...value.votes },
    viewerKnown: viewerKnown || !!numbers?.viewerKnown,
  };
  listeners.forEach((l) => l());
}

/** Rendered by the page's live hole: publishes the current counts, renders nothing. */
export function PublishPollNumbers({ value }: { value: PollNumbers }) {
  useLayoutEffect(() => publish(value), [value]);
  return null;
}

/** Rendered by a poll page's viewer hole (on the server, in the page's response): the viewer's
 *  own votes, `{}` signed out. Renders nothing. */
export function PublishViewerVotes({ votes }: { votes: Record<string, string> }) {
  useLayoutEffect(() => publish({ votes }, true), [votes]);
  return null;
}

/**
 * "Your vote" on a page built at deploy (`/polls`): when the shell's viewer is signed in (asked
 * only when the hint says so), asks `loadPollViewerVotes` for the polls on the page and publishes
 * them; signed out, publishes that there are none at once. Renders nothing.
 */
export function PollViewerVotes({ pollIds }: { pollIds: string[] }) {
  const { status } = useViewer();
  const key = pollIds.join(",");
  useEffect(() => {
    if (status === "out" || (status === "in" && !key)) return publish({}, true);
    if (status !== "in") return;
    let cancelled = false;
    loadPollViewerVotes(key.split(",")).then(
      (votes) => {
        if (!cancelled) publish({ votes }, true);
      },
      (error) => {
        console.error("[polls] viewer votes failed", error);
        if (!cancelled) publish({}, true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [status, key]);
  return null;
}
