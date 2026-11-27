"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";
import { formatCents } from "@/lib/pledging/shared";
import type { SupporterRow, SupporterSort } from "@/lib/nomination/supporterRows";
import { getInitials } from "@/utils/utils";

/**
 * THE SUPPORTERS LIST INSIDE THE VOTE CARD (both mounts).
 *
 * It began as the airy prototype's GoFundMe-style "recent donations" list (Brian, 2026-09-26)
 * and took over the rail's separate Supporters box on 2026-09-28: the sort control moved in
 * here and the title names the order ("Recent votes", "Top boosters", "Top backers"). The rows
 * are the page's `buildSupporterRows` output for the chosen sort, so this costs no request, and
 * they arrive already filtered for privacy (public signatures only, the pledge board's own
 * leaderboard opt-in), which is why nothing here decides who may be named.
 *
 * THE ROTATION. Three rows show; every `SUPPORTERS_ROTATE_MS` the list moves up one row, through
 * the whole sorted set and around again. What makes that safe:
 *
 *  1. Every row is laid out at a fixed height and only a transform moves, so the card never
 *     changes height. The first rows are rendered again after the last (hidden from assistive
 *     tech) so the wrap slides on instead of jumping back.
 *  2. The DOM order never changes, only the transform, so a screen reader reads a stable list,
 *     and nothing is live-announced.
 *  3. It runs on timers, never `requestAnimationFrame` or `transitionend`: a hidden tab pauses
 *     rAF, and anything gated on one deadlocks (g50).
 *  4. It starts after mount (the first render matches the server), holds while the pointer or
 *     focus is inside, never starts under prefers-reduced-motion, and does not run at all with
 *     three rows or fewer.
 */

/** Rows on screen at once. */
const SUPPORTERS_VISIBLE = 3;
/** How long the list holds before it moves up one row. */
export const SUPPORTERS_ROTATE_MS = 1200;
/** The slide itself. */
export const SUPPORTERS_SLIDE_MS = 350;
/** Fixed row height and the gap under it; a step moves exactly one of each. */
const ROW_PX = 40;
const GAP_PX = 14;
const STEP_PX = ROW_PX + GAP_PX;

/** The list's title for each order. */
const SUPPORTER_LIST_TITLE: Record<SupporterSort, string> = {
  recent: "Recent votes",
  boosters: "Top boosters",
  pledgers: "Top backers",
};

const SORT_OPTION_LABEL: Record<SupporterSort, string> = {
  recent: "Recent",
  boosters: "Top boosters",
  pledgers: "Top backers",
};

const EMPTY_LINE: Record<Exclude<SupporterSort, "recent">, string> = {
  boosters: "No boosters yet.",
  pledgers: "No backers yet.",
};

/** The page names a supporter with no public name "Anonymous"; the avatar says so too. */
const ANONYMOUS = "Anonymous";

/**
 * The line under a name, suited to the order: the money the order ranks by, or the vote's
 * ordinal on the recent list. A supporter with no vote of theirs on the list (a booster or
 * backer who voted privately, or not at all) shows what they gave instead.
 */
export function supporterDetail(row: SupporterRow, sort: SupporterSort, pledgingOn: boolean): string | null {
  const boosted = row.boostCents > 0 ? `${formatCents(row.boostCents)} boosted` : null;
  const pledged = pledgingOn && row.pledgeCents > 0 ? `${formatCents(row.pledgeCents)} pledged` : null;
  if (sort === "boosters") return boosted;
  if (sort === "pledgers") return pledged;
  if (row.signatureNumber && row.signatureNumber > 0) {
    return `Voter #${row.signatureNumber.toLocaleString("en-US")}`;
  }
  return pledged ?? boosted;
}

function SupporterListRow({
  row,
  sort,
  pledgingOn,
  clone,
}: {
  row: SupporterRow;
  sort: SupporterSort;
  pledgingOn: boolean;
  clone?: boolean;
}) {
  const anonymous = row.displayName === ANONYMOUS;
  const detail = supporterDetail(row, sort, pledgingOn);
  return (
    <li
      aria-hidden={clone || undefined}
      data-supporter-row={clone ? "clone" : "row"}
      className="flex h-10 flex-none items-center gap-3"
    >
      <HexagonVoterAvatar
        src={anonymous ? undefined : row.avatarUrl}
        alt={row.displayName}
        initials={anonymous ? "?" : getInitials(row.displayName)}
        size="sm"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium leading-5 text-dld-ink dark:text-white">
          {row.displayName}
        </span>
        {detail && (
          <span className="block truncate text-[13px] leading-[18px] tabular-nums text-dld-ink/55 dark:text-white/55">
            {detail}
          </span>
        )}
      </span>
      {row.time && (
        <TimeAgoDisplay
          timestamp={row.time}
          className="flex-none text-[13px] text-dld-ink/50 dark:text-white/50"
        />
      )}
    </li>
  );
}

export function RecentVotesList({
  rows,
  sort,
  onSortChange,
  showBackers,
  totalCount,
  onSeeAll,
}: {
  /** The page's `buildSupporterRows` output for `sort`, already capped. */
  rows: SupporterRow[];
  sort: SupporterSort;
  onSortChange: (sort: SupporterSort) => void;
  /**
   * Offer "Top backers". Only where pledging is live: with it off every pledged total is zero,
   * so the order would sort by nothing.
   */
  showBackers: boolean;
  totalCount: number;
  onSeeAll: () => void;
}) {
  const titleId = useId();
  const count = rows.length;
  const rotates = count > SUPPORTERS_VISIBLE;
  const rowsKey = rows.map((row) => row.key).join("|");

  // How many rows have moved past the top. Reaching `count` shows the copies of the first rows,
  // which is when it snaps back to 0 with no transition.
  const [step, setStep] = useState(0);
  const [sliding, setSliding] = useState(false);
  // Refs, not state: holding must not restart the interval, and the tick reads them fresh.
  const hold = useRef({ hover: false, focus: false, press: false });

  // A new order (or a new set of rows) starts again from the top.
  useEffect(() => {
    setSliding(false);
    setStep(0);
  }, [sort, rowsKey]);

  useEffect(() => {
    if (!rotates) return;
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      const h = hold.current;
      if (h.hover || h.focus || h.press) return;
      setSliding(true);
      // Never past the copies: a throttled background tab can deliver a tick before the snap.
      setStep((s) => Math.min(s + 1, count));
    }, SUPPORTERS_ROTATE_MS);
    return () => window.clearInterval(id);
  }, [rotates, sort, rowsKey, count]);

  // The wrap: once the copy of the first row is on top, jump back to the real one unseen.
  const atEnd = rotates && step >= count;
  useEffect(() => {
    if (!atEnd) return;
    const id = window.setTimeout(() => {
      setSliding(false);
      setStep(0);
    }, SUPPORTERS_SLIDE_MS);
    return () => window.clearTimeout(id);
  }, [atEnd]);

  // Nobody public has supported yet. A money order with nobody in it keeps its header, so the
  // control that chose it is still there to choose again.
  if (count === 0 && sort === "recent") return null;

  const slots = Math.max(1, Math.min(SUPPORTERS_VISIBLE, count));
  const viewportPx = slots * ROW_PX + (slots - 1) * GAP_PX;
  const offsetPx = step * STEP_PX;

  return (
    <div
      className="mt-7 border-t border-[#342249]/[0.08] pt-5 dark:border-white/[0.08]"
      data-supporters-list
      onPointerEnter={() => {
        hold.current.hover = true;
      }}
      onPointerLeave={() => {
        hold.current.hover = false;
      }}
      onPointerDown={(e) => {
        // Touch only: a mouse is already covered by hover, and a mouse press that ends outside
        // (the select's own popup) would never deliver the pointerup that releases it.
        if (e.pointerType !== "mouse") hold.current.press = true;
      }}
      onPointerUp={() => {
        hold.current.press = false;
      }}
      onPointerCancel={() => {
        hold.current.press = false;
      }}
      onFocus={() => {
        hold.current.focus = true;
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hold.current.focus = false;
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <p id={titleId} className="text-[14px] font-semibold text-dld-ink dark:text-white">
          {SUPPORTER_LIST_TITLE[sort]}
        </p>
        {/*
          A native select, not a custom menu. Three options in a card; the platform's own control
          is keyboard- and screen-reader-correct for free, and on mobile it opens the OS picker
          instead of a list that has to be scrolled inside an already-scrolling rail.
        */}
        <span className="relative flex-none">
          <select
            aria-label="Order supporters by"
            data-testid="supporters-sort"
            value={sort}
            onChange={(e) => onSortChange(e.target.value as SupporterSort)}
            className="h-7 cursor-pointer appearance-none rounded-lg border border-[#342249]/[0.12] bg-transparent pl-2.5 pr-7 text-[13px] font-medium text-dld-ink/70 transition-colors hover:border-[#342249]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 dark:border-white/[0.12] dark:text-white/70 dark:[color-scheme:dark] dark:hover:border-white/25"
          >
            <option value="recent">{SORT_OPTION_LABEL.recent}</option>
            <option value="boosters">{SORT_OPTION_LABEL.boosters}</option>
            {showBackers && <option value="pledgers">{SORT_OPTION_LABEL.pledgers}</option>}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-dld-ink/50 dark:text-white/50"
          />
        </span>
      </div>

      <div className="mt-3.5 overflow-hidden" style={{ height: viewportPx }}>
        {count === 0 ? (
          <p className="flex h-10 items-center text-[13px] text-dld-ink/55 dark:text-white/55">
            {EMPTY_LINE[sort as Exclude<SupporterSort, "recent">]}
          </p>
        ) : (
          <ul
            aria-labelledby={titleId}
            className="flex flex-col"
            style={{
              gap: GAP_PX,
              transform: `translateY(${-offsetPx}px)`,
              transition: sliding ? `transform ${SUPPORTERS_SLIDE_MS}ms cubic-bezier(0.2, 0, 0, 1)` : "none",
            }}
          >
            {rows.map((row) => (
              <SupporterListRow key={row.key} row={row} sort={sort} pledgingOn={showBackers} />
            ))}
            {rotates &&
              rows
                .slice(0, SUPPORTERS_VISIBLE)
                .map((row) => (
                  <SupporterListRow key={`${row.key}:again`} row={row} sort={sort} pledgingOn={showBackers} clone />
                ))}
          </ul>
        )}
      </div>

      <button
        type="button"
        onClick={onSeeAll}
        className="group mt-5 inline-flex items-center gap-1.5 text-[14px] font-semibold text-dld-ink hover:text-dld-violet dark:text-white"
      >
        See all {totalCount.toLocaleString("en-US")} {totalCount === 1 ? "vote" : "votes"}
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </button>
    </div>
  );
}
