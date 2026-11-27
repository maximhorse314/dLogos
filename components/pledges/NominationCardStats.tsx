"use client";

import type { ReactNode } from "react";
import { NominationBoostHover, NominationPledgeHover } from "./NominationMoneyBadges";
import type { CardMetaStat, NominationCardStats as CardStats } from "@/lib/pledging/cardPrimaryStat";
import { withoutPledgeStats } from "@/lib/pledging/cardPrimaryStat";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";
import c from "@/app/_shared/sections/nominationCard/nominationCardStats.module.css";

/**
 * THE NOMINATION CARD'S STAT AREA — exactly two rows, on all six card surfaces.
 *
 * Row 1 is the lead figure at the CARD'S OWN display size; row 2 is one quiet
 * line of whatever is left, joined by " · ", each figure in its own ink. What
 * appears in each row is decided once by `nominationCardStats`
 * (lib/pledging/cardPrimaryStat) and never composed per card — this component
 * only lays the model out.
 *
 * WHY IT TAKES CLASSES INSTEAD OF OWNING ITS TYPE. The six surfaces live in
 * four different CSS modules at four different scales (a landing poster's
 * numeral is 50px, an explore rail's is 20px). A component that owned the type
 * would have to pick one and would be wrong five times. So the host passes its
 * existing numeral and label classes and the lead lands at the size that card
 * already had — in BOTH the money and the vote case, which is what makes a row
 * of cards read as one system.
 *
 * THE HOVER FOLLOWS THE MONEY. The retired money pill was the only place a card
 * could name WHO paid; now the pledged figure (lead or meta) carries the
 * top-backers hover and the boosted figure carries the top-boosters one. Both
 * are lazy and uncontrolled (see NominationMoneyBadges), and a card with no
 * nominee identity renders its figures with no hover at all.
 */

export interface NominationCardStatsClasses {
  /** The host's lead row (its own margins, hairline and alignment). */
  row?: string;
  /** The host's display numeral. */
  numeral: string;
  /** The host's muted label. */
  label: string;
  /** The host's muted sub-line type. Height is reserved by this module. */
  meta?: string;
  /** The host's hover-trigger box, when it has one; a portable default is used otherwise. */
  hover?: string;
}

export interface NominationCardStatsProps {
  stats: CardStats;
  /** Identity for the contributor hovers. Absent identity simply means no hover. */
  podcastId: string;
  nomineeProfileId?: string | null;
  xHandle?: string | null;
  classes: NominationCardStatsClasses;
  /**
   * Remounts the lead numeral when it changes, so a host's tick animation
   * replays on a fresh vote (the explore grid's optimistic count).
   */
  numeralKey?: string | number;
  /** Extra class on the lead numeral — the host's own animation state. */
  numeralClassName?: string;
  /**
   * Replaces the VOTE lead when the surface's own rule says the count is too
   * weak to state as a numeral (fan home's suggestions, t61's weak-count rule).
   * Never replaces a money lead: a pledged figure is a different claim and a
   * dollar is a dollar at any size.
   */
  weakVoteLead?: ReactNode;
}

function MetaPart({
  part,
  podcastId,
  nomineeProfileId,
  xHandle,
}: {
  part: CardMetaStat;
  podcastId: string;
  nomineeProfileId?: string | null;
  xHandle?: string | null;
}) {
  const text = `${part.value} ${part.word}`;

  if (part.kind === "votes") {
    return (
      <span className={c.part} data-stat="votes">
        {text}
      </span>
    );
  }

  const Hover = part.kind === "pledged" ? NominationPledgeHover : NominationBoostHover;
  const ink = part.kind === "pledged" ? c.gold : c.boost;

  return (
    <Hover
      podcastId={podcastId}
      nomineeProfileId={nomineeProfileId}
      xHandle={xHandle}
      triggerClassName={c.metaHover}
    >
      <span className={`${c.part} ${ink}`} data-stat={part.kind}>
        {text}
      </span>
    </Hover>
  );
}

export function NominationCardStats({
  stats: incomingStats,
  podcastId,
  nomineeProfileId,
  xHandle,
  classes,
  numeralKey,
  numeralClassName,
  weakVoteLead,
}: NominationCardStatsProps) {
  /*
   * THE PLEDGE GATE LIVES HERE, NOT AT THE SIX CALL SITES. Every nomination card in
   * the product renders this component, so gating inside it is what makes "no pledged
   * figure on production" true of all of them at once — including any card added later,
   * which inherits the rule by construction rather than by someone remembering.
   *
   * With pledging off the card reverts to its vote-led form and the gold figure (and
   * with it the top-backers hover) is gone. The BOOSTED figure stays: boost is live and
   * is not flagged.
   */
  const pledgingUi = usePledgingUiEnabled();
  const stats = pledgingUi ? incomingStats : withoutPledgeStats(incomingStats);
  const { lead } = stats;
  const numeralClasses = [
    classes.numeral,
    lead.kind === "pledged" ? c.gold : null,
    numeralClassName,
  ]
    .filter(Boolean)
    .join(" ");

  const figure = (
    <>
      <span key={numeralKey} className={numeralClasses}>
        {lead.value}
      </span>
      <span className={classes.label}>{lead.label}</span>
    </>
  );

  return (
    <>
      <div className={classes.row} data-stat-lead={lead.kind}>
        {lead.kind === "pledged" ? (
          <NominationPledgeHover
            podcastId={podcastId}
            nomineeProfileId={nomineeProfileId}
            xHandle={xHandle}
            triggerClassName={classes.hover ?? c.leadHover}
          >
            {figure}
          </NominationPledgeHover>
        ) : weakVoteLead ? (
          <span className={classes.label}>{weakVoteLead}</span>
        ) : (
          figure
        )}
      </div>

      {/* Empty on a vote-only nomination, and it keeps its height either way —
          that reserved line is what makes a row of cards bottom out flat. */}
      <div
        className={classes.meta ? `${c.meta} ${classes.meta}` : c.meta}
        data-stat-meta={stats.meta.length > 0 ? "filled" : "empty"}
      >
        {stats.meta.map((part, i) => (
          <span key={part.kind}>
            {i > 0 && (
              <span className={c.sep} aria-hidden="true">
                {" · "}
              </span>
            )}
            <MetaPart
              part={part}
              podcastId={podcastId}
              nomineeProfileId={nomineeProfileId}
              xHandle={xHandle}
            />
          </span>
        ))}
      </div>
    </>
  );
}
