import { formatCents } from "@/lib/pledging/shared";

/**
 * WHAT A NOMINATION CARD SAYS ABOUT ITSELF, IN TWO ROWS.
 *
 * Every nomination card in the product carries a stat area, and until now it
 * grew a row per fact: a display numeral, a demoted text line, and a pill of
 * money badges. Three facts in three visual grammars, stacked, so a card
 * carrying money stood taller and looked louder than the vote-only card beside
 * it and the grid read ragged. This module defines the replacement, and it is
 * the same on all six card surfaces:
 *
 *   ROW 1, THE LEAD -- one figure at the card's own display-numeral size with
 *   its own muted label. Past a hundred dollars pledged the money is the
 *   stronger claim (a hundred people who clicked once and a hundred dollars
 *   committed are not the same statement), so the money leads; otherwise the
 *   vote count leads exactly as it always did.
 *
 *   ROW 2, THE META -- one quiet line joining whatever is left with " · ",
 *   each figure wearing its own ink (gold pledge, blue boost, muted votes). A
 *   figure that is zero or absent is simply omitted; there is never a "$0".
 *   When nothing is left the line renders EMPTY AND KEEPS ITS HEIGHT, which is
 *   the whole point: a money card and a vote-only card bottom out identically.
 *
 * THE DECISION LIVES HERE, ONCE. Six card components render this area (the
 * explore grid and rails, the landing's featured and grid cards, the fan
 * dashboard's board and suggestions). Six `if (cents > 10000)` would be six
 * chances for the threshold, the wording or the plural to drift apart, and a
 * reader moving between /explore and /speakers would meet two different cards
 * for the same nomination. The cards render this model and compose nothing.
 *
 * WHAT IS DELIBERATELY NOT HERE: `NominationMoneyBadges`. The pill is retired
 * from every CARD surface -- its two figures are rows 1 and 2 now -- and stays
 * exactly as it was on the ROW surfaces (the podcast and speaker leaderboards),
 * where a card's two-row anatomy has nowhere to live. The colour law is
 * unchanged either way: gold is the only mark a pledge ever wears, blue the
 * only one a boost does.
 */

/**
 * Above this, money leads. Strictly above: a card sitting at exactly $100 keeps
 * votes in front, so "more than $100" means what it says.
 */
export const MONEY_LEADS_ABOVE_CENTS = 10_000;

/** True when this nomination's pledged total outranks its vote count. */
export function moneyLeadsCard(pledgeTotalCents?: number | null): boolean {
  return (
    typeof pledgeTotalCents === "number" &&
    Number.isFinite(pledgeTotalCents) &&
    pledgeTotalCents > MONEY_LEADS_ABOVE_CENTS
  );
}

/** A real amount, or 0. Absent, null, NaN and Infinity are all "no money". */
function usableCents(cents?: number | null): number {
  return typeof cents === "number" && Number.isFinite(cents) && cents > 0 ? cents : 0;
}

export type CardStatKind = "votes" | "pledged" | "boosted";

/** The card's big figure and the word that names it. */
export interface CardLeadStat {
  kind: "votes" | "pledged";
  /** Formatted: "$445" or "11". */
  value: string;
  /** The label under or beside it: "Pledged", "Votes", "votes so far". */
  label: string;
  /** Present on a money lead, so a caller can key a hover off the real amount. */
  cents?: number;
  /** Present on a vote lead. */
  count?: number;
}

/** One part of the meta line: a figure and the lowercase word joined to it. */
export interface CardMetaStat {
  kind: CardStatKind;
  /** Formatted: "$189" or "24". */
  value: string;
  /** "boosted", "pledged", "votes" -- always lowercase, it sits mid-sentence. */
  word: string;
  cents?: number;
  count?: number;
}

export interface NominationCardStats {
  /** True when `lead` is the pledged total rather than the vote count. */
  moneyLeads: boolean;
  /** Row 1. Always present -- every card leads with something. */
  lead: CardLeadStat;
  /**
   * The vote lead this card WOULD have carried, computed whether or not money
   * won. It exists so `withoutPledgeStats` can put the card back into its
   * vote-led form without the caller re-deriving a label it already spelled
   * (the casing and the window suffix are decided once, here).
   */
  voteLead: CardLeadStat;
  /**
   * Row 2, in render order. EMPTY IS A REAL ANSWER: a vote-only nomination has
   * nothing to demote, and the line still takes its space so the row of cards
   * ends flat.
   */
  meta: CardMetaStat[];
}

export interface NominationCardStatsArgs {
  votes: number;
  pledgeTotalCents?: number | null;
  boostTotalCents?: number | null;
  /**
   * The card's own casing for the vote word -- the grid cards say "Votes", the
   * rails say "votes". The plural is applied here so no card spells it itself.
   * The meta line lowercases it regardless, since there it sits mid-sentence.
   */
  voteWord?: string;
  /**
   * A surface's own wording for the vote LEAD's label (the landing poster says
   * "votes so far"). Ignored when money leads -- that label is "Pledged"
   * everywhere, because the figure means the same thing everywhere.
   */
  voteLeadLabel?: string;
  /**
   * The window the vote count names ("this month"), appended wherever that
   * count appears -- the lead label AND the meta line. It travels WITH the
   * figure by construction: a 30-day count that loses its suffix on the way to
   * the meta line would read as an all-time total, and the same-looking number
   * must never claim two different windows.
   */
  voteSuffix?: string;
}

/**
 * The card's stat area, resolved. Formatting lives here too, so a promoted
 * dollar figure reads identically to the badge it replaced (`formatCents`, the
 * app's one money formatter) and a vote count keeps the grouping every card
 * already used.
 */
export function nominationCardStats(args: NominationCardStatsArgs): NominationCardStats {
  const {
    votes,
    pledgeTotalCents,
    boostTotalCents,
    voteWord = "Vote",
    voteLeadLabel,
    voteSuffix,
  } = args;

  const pledged = usableCents(pledgeTotalCents);
  const boosted = usableCents(boostTotalCents);
  const suffix = voteSuffix ? ` ${voteSuffix}` : "";
  const voteLabel = `${votes === 1 ? voteWord : `${voteWord}s`}${suffix}`;
  const voteValue = votes.toLocaleString("en-US");

  const votesMeta: CardMetaStat = {
    kind: "votes",
    value: voteValue,
    word: voteLabel.toLowerCase(),
    count: votes,
  };
  const boostedMeta: CardMetaStat = {
    kind: "boosted",
    value: formatCents(boosted),
    word: "boosted",
    cents: boosted,
  };
  const pledgedMeta: CardMetaStat = {
    kind: "pledged",
    value: formatCents(pledged),
    word: "pledged",
    cents: pledged,
  };

  const voteLead: CardLeadStat = {
    kind: "votes",
    value: voteValue,
    label: voteLeadLabel ?? voteLabel,
    count: votes,
  };

  if (moneyLeadsCard(pledgeTotalCents)) {
    const meta: CardMetaStat[] = [];
    // A nomination can carry money before anyone has voted; "0 votes" beside a
    // real pledged total is a claim nobody made, so it is omitted rather than
    // printed as a zero.
    if (votes > 0) meta.push(votesMeta);
    if (boosted > 0) meta.push(boostedMeta);
    return {
      moneyLeads: true,
      lead: { kind: "pledged", value: formatCents(pledged), label: "Pledged", cents: pledged },
      voteLead,
      meta,
    };
  }

  const meta: CardMetaStat[] = [];
  if (pledged > 0) meta.push(pledgedMeta);
  if (boosted > 0) meta.push(boostedMeta);
  return {
    moneyLeads: false,
    lead: voteLead,
    voteLead,
    meta,
  };
}

/**
 * The same card with every pledged figure removed, and nothing else changed.
 *
 * Used when the pledging UI is off (`lib/pledging/pledgingUi`): the card goes back
 * to its vote-led form and the gold pledged figure disappears from both rows.
 * BOOST IS UNTOUCHED — boost is not flagged, and a card that lost its boosted
 * figure alongside the pledged one would be understating money that is live.
 *
 * Pure, so the "what does a card say with pledging off" question is answerable
 * without rendering anything.
 */
export function withoutPledgeStats(stats: NominationCardStats): NominationCardStats {
  if (!stats.moneyLeads && !stats.meta.some((part) => part.kind === "pledged")) return stats;
  return {
    moneyLeads: false,
    lead: stats.voteLead,
    voteLead: stats.voteLead,
    /*
     * A money-led card demoted its votes to the meta line, so promoting them back
     * to the lead has to take them OUT of it — otherwise the same count is stated
     * twice, once big and once small.
     */
    meta: stats.meta.filter(
      (part) => part.kind !== "pledged" && !(stats.moneyLeads && part.kind === "votes")
    ),
  };
}
