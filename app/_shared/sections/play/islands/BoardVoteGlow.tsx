"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { VOTE_GLOW_MS, countWithVote, useJustVoted } from "@/hooks/useJustVoted";
import type { NominationVoteCast } from "@/lib/nomination/voteCastEvent";
import { formatNumber } from "@/utils/utils";

/**
 * A vote lands on the page's board at once (`hooks/useJustVoted.ts`, as `V3PodcastPage` and `KOLProfileView` wire
 * it): the row's count steps up and the row glows for 2.8s while its count pops, then the board is re-read from the
 * server (`refreshPage(router)`). The board is server markup, so this island reaches its rows by attribute: each row
 * carries `data-board-key`, its count `data-board-votes`.
 *
 * The count is written to the count's own text node (the node React updates), so a refresh that brings a new
 * figure replaces it and one that does not yet include the vote leaves the stepped-up figure standing.
 *
 * Not ported: the original also adds a row up front for a vote that started a new nomination; here that row
 * arrives with the refresh.
 */

/** Which votes belong to this board, and under which row key. */
export type BoardVoteScope =
  | { kind: "podcast"; podcastId: string }
  | { kind: "speaker"; nomineeSlug: string | null; nomineeXHandle: string | null };

const GLOW = ["motion-safe:animate-vote-glow"];
const POP = ["inline-block", "motion-safe:animate-vote-pop"];

function rowsFor(key: string): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>(`[data-board-key="${CSS.escape(key)}"]`));
}

function countNode(row: HTMLElement): Text | null {
  const node = row.querySelector("[data-board-votes]")?.firstChild;
  return node && node.nodeType === Node.TEXT_NODE ? (node as Text) : null;
}

/** A board count as drawn: digits (with separators). An abbreviated one ("1.2K") has no exact figure to step. */
function parseCount(text: string | null | undefined): number | null {
  if (!text || /[KM]/i.test(text)) return null;
  const n = Number(text.replace(/[^0-9]/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function keyForScope(scope: BoardVoteScope, cast: NominationVoteCast): string | null {
  if (scope.kind === "podcast") return cast.podcastId === scope.podcastId ? cast.nomineeSlug ?? cast.nomineeXHandle : null;
  const handle = scope.nomineeXHandle ? `@${scope.nomineeXHandle.replace(/^@/, "").toLowerCase()}` : null;
  const mine = (!!cast.nomineeSlug && cast.nomineeSlug === scope.nomineeSlug) || (!!handle && cast.nomineeXHandle === handle);
  return mine ? cast.podcastId : null;
}

/** `format`: how the board draws a count — as is (the podcast board) or `formatNumber` (the speaker board). */
export function BoardVoteGlow({ scope, format = "plain" }: { scope: BoardVoteScope; format?: "plain" | "short" }) {
  const router = useRouter();
  const { voted, glowKey } = useJustVoted({
    keyOf: (cast) => keyForScope(scope, cast),
    countOf: (key) => {
      const row = rowsFor(key)[0];
      return row ? parseCount(countNode(row)?.nodeValue) : null;
    },
    refresh: () => refreshPage(router),
  });

  // The counts: every row with a vote in it shows at least the count when the vote went in, plus one.
  const shown = useRef<Record<string, string>>({});
  useEffect(() => {
    for (const [key, vote] of Object.entries(voted)) {
      for (const row of rowsFor(key)) {
        const node = countNode(row);
        const server = parseCount(node?.nodeValue);
        if (!node || server === null) continue;
        shown.current[key] ??= node.nodeValue ?? "";
        const next = countWithVote(server, vote);
        if (next !== server) node.nodeValue = format === "short" ? formatNumber(next) : String(next);
      }
    }
    // A vote taken back (Swipe's undo, a failed write): its row shows what it did before.
    for (const key of Object.keys(shown.current)) {
      if (voted[key]) continue;
      for (const row of rowsFor(key)) {
        const node = countNode(row);
        if (node) node.nodeValue = shown.current[key];
      }
      delete shown.current[key];
    }
  }, [format, voted]);

  // The glow, on the row the vote just landed on (desktop row and phone card alike).
  useEffect(() => {
    if (!glowKey) return undefined;
    const rows = rowsFor(glowKey);
    for (const row of rows) {
      row.dataset.voteGlow = "true";
      row.classList.add(...GLOW);
      row.querySelector("[data-board-votes]")?.classList.add(...POP);
    }
    const t = window.setTimeout(() => clear(rows), VOTE_GLOW_MS);
    return () => {
      window.clearTimeout(t);
      clear(rows);
    };
  }, [glowKey]);

  return null;
}

function clear(rows: HTMLElement[]) {
  for (const row of rows) {
    delete row.dataset.voteGlow;
    row.classList.remove(...GLOW);
    row.querySelector("[data-board-votes]")?.classList.remove(...POP);
  }
}
