"use client";

import React, { useEffect, useState } from "react";
import x from "@/app/(app)/home/_components/dashboard/fanHome.module.css";
import { ArcPattern } from "@/components/explore-delphi/ArcPattern";
import { engagementTotals, formatCount } from "./fanLogic";
import { formatCents } from "@/lib/pledging/shared";
import { StatModal, type StatKey } from "./StatModal";
import type { Campaign } from "./types";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";

/**
 * The identity band, in the delphi register: warm paper, the brand arcs as
 * texture, a serif greeting, and the six-cell engagement rail beside it. The
 * four checklist-backed counts come off the SAME campaign rows the board
 * renders, so band and board can never disagree.
 */

/**
 * The greeting can only be computed on the CLIENT. This route is statically
 * prerendered, so calling it during render bakes the build machine's hour into
 * the HTML and every visitor whose local hour lands in a different bucket
 * hydrates with different text — React 418/425, and a stale greeting besides.
 * Gated on mount instead: server and first paint agree on the neutral form,
 * then the time-aware one takes over.
 */
function useGreeting(): string {
  const [greeting, setGreeting] = useState("Welcome back");
  useEffect(() => {
    const h = new Date().getHours();
    setGreeting(`Good ${h < 12 ? "morning" : h < 18 ? "afternoon" : "evening"}`);
  }, []);
  return greeting;
}

export function Masthead({
  variant = "full",
  firstName,
  campaigns,
  questionsFiled,
  nextActionsCount = 0,
  pledgedCents = null,
}: {
  variant?: "full" | "empty" | "loading";
  firstName: string;
  campaigns: Campaign[];
  /** Null when unreadable: /api/v2/topics has no per-creator filter, so a real
   *  figure cannot be fetched and the cell is omitted rather than zeroed. */
  questionsFiled: number | null;
  /** Supplied by the page from the SAME filtered rows the band renders, so
   *  a dismissed action drops out of the tagline too. */
  nextActionsCount?: number;
  /**
   * What the fan has pledged, in cents, across STANDING pledges only — summed by
   * the hook from the pledge contracts, since a campaign carries only whether a
   * pledge stands and never its amount.
   *
   * `null` means the read has not answered, which is NOT the same as nothing
   * pledged: the cell keeps its placeholder rather than claiming a zero.
   */
  pledgedCents?: number | null;
}) {
  const [openStat, setOpenStat] = useState<StatKey | null>(null);
  const greeting = useGreeting();
  const pledgingUi = usePledgingUiEnabled();

  const totals = engagementTotals(campaigns);

  const cells: Array<{ key: string; label: string; value: string; soon?: boolean }> = [
    { key: "votes", label: "Votes", value: formatCount(totals.votes) },
    { key: "comments", label: "Comments", value: formatCount(totals.comments) },
    { key: "shares", label: "Shares", value: formatCount(totals.shares) },
    { key: "topics", label: "Topics", value: formatCount(totals.topics) },
  ];
  if (questionsFiled !== null) {
    cells.splice(3, 0, { key: "questions", label: "Questions", value: formatCount(questionsFiled) });
  }
  // Boosts is a real count now: GET /api/v2/nomination-boosts/mine reads the
  // fan's own completed boosts across every nomination. It sits before Pledges
  // because it is money that has actually moved.
  cells.push({ key: "boosts", label: "Boosts", value: formatCount(totals.boosts) });
  /**
   * PLEDGES ALWAYS MOUNTS (Ankit, 2026-08-19), reversing P6-R6's
   * push-only-when-counted rule for this one cell: a five-cell rail leaves a
   * hole in the 3x2 grid that reads as a stat that failed to load ("feels
   * broken"), so the sixth box states "Soon" instead of being absent. The
   * moment a standing pledge exists (pledgeStandsNow -- the count goes DOWN on
   * revoke, which is why the drill-down labels states) and the pledging UI is
   * on (`lib/pledging/pledgingUi`), the placeholder yields to the real count.
   * The Soon cell is a disabled button, never a door to a drill-down about a
   * capability nothing else on the page mentions.
   */
  /*
   * MONEY, NOT A COUNT (Ankit, 2026-08-13). This cell used to read "2" — the number
   * of campaigns carrying a standing pledge — which is the one figure a fan does not
   * want here: they want to see what they have put behind these conversations. The
   * count still governs WHETHER the cell is real (`totals.pledges > 0`, the same
   * standing-pledge rule as the checklist step, so the cell disappears again when a
   * pledge is revoked); the AMOUNT is what it says. A null `pledgedCents` means the
   * read has not answered, and the placeholder holds rather than claiming a zero.
   */
  if (pledgingUi && totals.pledges > 0 && pledgedCents !== null && pledgedCents > 0) {
    cells.push({ key: "pledges", label: "Pledges", value: formatCents(pledgedCents) });
  } else {
    cells.push({ key: "pledges", label: "Pledges", value: "Soon", soon: true });
  }

  return (
    <div className={x.band}>
      <ArcPattern size={520} className={x.bandArcs} />

      <div className={x.bandInner}>
        <div className={x.bandCopy}>
          <div className={x.eyebrowRule}>
            <span className={x.eyebrow}>Your dashboard</span>
          </div>
          <h1 className={x.pageTitle}>
            {greeting}, {firstName}.
          </h1>
          <p className={x.tagline}>
            {variant === "loading"
              ? "Loading your nominations."
              : variant === "empty"
                ? "Your first campaign is one vote away."
                : "Here's how you are stewarding dialogos."}
          </p>
        </div>

        {/* No stat rail in the empty state OR while the queries are in flight:
            a row of zeros is a wall of dead counters, not a caption (the d7
            rule, facts carry the feeling). Rendering it during load also had
            the tagline claim the fan was fully caught up before the campaigns
            had even arrived. */}
        {variant === "full" && (
          <div
            data-fan-stats
            // The rail is a 3-column grid (its border rules encode that too),
            // but the cell COUNT varies: Questions only renders for the demo
            // persona, because /api/v2/topics has no per-creator filter. When
            // the count is not a multiple of 3 the trailing cells stretch to
            // fill the last row rather than leaving a hole that reads as a
            // missing stat.
            data-stat-remainder={cells.length % 3 === 0 ? undefined : String(cells.length % 3)}
            className={x.statGrid}
          >
            {cells.map((cell) => (
              <button
                key={cell.key}
                type="button"
                disabled={cell.soon}
                onClick={() => !cell.soon && setOpenStat(cell.key as StatKey)}
                aria-label={
                  cell.soon ? `${cell.label}: coming soon` : `Open your ${cell.label.toLowerCase()}`
                }
                data-fan-stat={cell.key}
                className={x.statCell}
              >
                <div className={cell.soon ? x.statSoon : x.statValue}>{cell.value}</div>
                <div className={x.statLabel}>{cell.label}</div>
              </button>
            ))}
          </div>
        )}
      </div>

      <StatModal openKey={openStat} onClose={() => setOpenStat(null)} campaigns={campaigns} />
    </div>
  );
}
