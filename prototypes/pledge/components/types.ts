/**
 * The Pot — pledge UX prototype types.
 *
 * One pot per nomination: a sum of conditional pledge commitments, released to
 * a single podcaster-chosen beneficiary only if the episode happens. Vocabulary
 * is deliberate and enforced (see the design doc's copy rules): "pledged" never
 * "raised", "committed" never "escrowed", "released to" never "we donate".
 *
 * Design doc: docs/archive/superpowers/specs/2026-07-29-pledge-pot-prototype-design.md
 */

export type PotStateId = "empty" | "early" | "surging" | "hundredk";

export interface Milestone {
  /** Threshold in cents. */
  thresholdCents: number;
  /** Short rung name, e.g. "Broadcast". */
  name: string;
  /** The action WE take when the rung is crossed — always something dLogos controls. */
  unlock: string;
}

/**
 * Pledging is universal: a fan backs the conversation, the HOST backs a guest
 * onto their own show, the GUEST backs their own appearance. Same pledge
 * object, same flow — role is context, and a principal's pledge is the
 * strongest social proof the board can show.
 */
export type PledgerRole = "fan" | "host" | "guest";

export interface Backer {
  id: string;
  /** Display name; anonymity opt-out renders "Anonymous activist". */
  name: string;
  handle?: string;
  amountCents: number;
  /** ISO date of the pledge — founding pledge = chronologically first. */
  pledgedAt: string;
  /** Defaults to "fan"; host/guest rows carry a principal chip. */
  role?: PledgerRole;
  isAnonymous?: boolean;
  /** True for the pledge that opened the pot. Permanent badge regardless of rank. */
  isFounder?: boolean;
  /** True for the just-made pledge belonging to the current visitor. */
  isYou?: boolean;
}

export type UpdateKind = "opened" | "milestone" | "delivered" | "response" | "broadcast" | "news";

export interface UpdateEntry {
  id: string;
  kind: UpdateKind;
  /** Human date label, e.g. "Jul 14". */
  dateLabel: string;
  title: string;
  detail?: string;
  /** Marks entries still awaiting an outcome ("response pending"). */
  pending?: boolean;
}

/** A "What People Are Saying" comment — community voice, not money. */
export interface Voice {
  id: string;
  name: string;
  initials: string;
  when: string;
  text: string;
}

/** A supporter-table row — voters lead; pledgers and boosters carry amounts. */
export interface Supporter {
  id: string;
  name: string;
  initials: string;
  when: string;
  kind: "voted" | "pledged" | "boosted";
  amountCents?: number;
  /** Optional comment, quoted in the row like the live page. */
  comment?: string;
}

export interface Beneficiary {
  name: string;
  /** e.g. "children's health research" — one clause of what they do. */
  mission: string;
  imageUrl?: string | null;
  /** Who picked them. Prototype premise: the show. */
  chosenBy: string;
}

export interface ActivityEntry {
  id: string;
  actor: string;
  initials: string;
  /** e.g. "pledged $500 for Michael Saylor" */
  action: string;
  kind: "pledged" | "voted" | "boosted";
  when: string;
}

export interface Topic {
  id: string;
  text: string;
  upvotes: number;
}

export interface PotPairing {
  guestName: string;
  guestImageUrl: string;
  showName: string;
  showHost: string;
  showImageUrl: string;
  /** Real nomination link so the prototype can be checked against the product. */
  nominationHref: string;
  votesCount: number;
}

export interface PotSnapshot {
  stateId: PotStateId;
  totalCents: number;
  backers: Backer[];
  updates: UpdateEntry[];
}

export interface PotData {
  pairing: PotPairing;
  beneficiary: Beneficiary;
  milestones: Milestone[];
  /** "Charged only if the episode happens by …" */
  windowLabel: string;
  /** The Case section: guest/podcast card blurbs + the case prose. */
  guestBlurb: string;
  podcastBlurb: string;
  caseProse: string[];
  /** Activity chiron entries under the hero (pot-aware). */
  activity: ActivityEntry[];
  /** Shape-what-gets-discussed seed topics. */
  topics: Topic[];
  /** What People Are Saying — community comments (not money). */
  voices: Voice[];
  /** Rail card: recent supporters, voters-led — the live page's card. */
  recentSupporters: Supporter[];
  snapshots: Record<PotStateId, PotSnapshot>;
}

/** Result of resolving where a total sits on the milestone ladder. */
export interface LadderPosition {
  /** Last crossed rung, or null before the first. */
  current: Milestone | null;
  /** Next rung to unlock, or null when the ladder is complete. */
  next: Milestone | null;
  /** Progress within the current rung, 0–100. 100 when the ladder is complete. */
  progressPct: number;
}

export interface PledgeReceipt {
  amountCents: number;
  feeCents: number;
  releasedCents: number;
  rank: number;
  newTotalCents: number;
  crossed: Milestone[];
}
