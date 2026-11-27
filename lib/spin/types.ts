/**
 * Spin — a slot machine for conversations. The left reel lands on a person,
 * the right reel lands on a show, and a verdict card says why that pairing
 * would be hilarious, absurd, timely, a great pick, or already a movement.
 *
 * The card shape below is deliberately the JSON a generation job would emit,
 * so the authored set in `data.ts` can be swapped for a pre-generated pool
 * without touching the machine.
 */

import type { SpinLane } from "./research/lanes";

export type { SpinLane };

export interface SpinSpeaker {
  key: string;
  name: string;
  /** Who they are, five words or fewer. */
  tagline: string;
  /** Raw external image URL, proxied at render time. */
  imageUrl: string;
  /** Production profile slug when the person exists on dLogos. */
  dlogosSlug: string | null;
  xHandle?: string | null;
  /** The Spin lanes they belong to (see research/lanes.ts). */
  lanes?: SpinLane[];
  /** Registry category slugs from research. Production has none for people yet. */
  categories?: string[];
  followers?: number;
}

export interface SpinShow {
  key: string;
  name: string;
  host: string;
  /** Raw external artwork URL, proxied at render time. */
  imageUrl: string;
  dlogosId: string | null;
  dlogosSlug: string | null;
  /**
   * Apple Podcasts id. The one key a show carries that is the SAME in every dLogos database
   * (ids and slugs differ between production and staging), so a pool built from production can
   * find its shows in a test database (poolForDatabase.ts).
   */
  itunesId?: number | null;
  lanes?: SpinLane[];
  /** Registry category slugs, normalized from the show's production categories. */
  categories?: string[];
}

/**
 * `uncharted` and `wanted` are the two verdicts nobody authors. The machine makes `uncharted` when a lock lands on a
 * pairing that has no card, and says so instead of bluffing. A page's own Spin makes `wanted` for a real nomination
 * too small to call a jackpot (under `PROVEN_JACKPOT_VOTES`), from its real count and nothing else.
 */
export type Verdict = "hilarious" | "absurd" | "timely" | "great_pick" | "jackpot" | "wanted" | "uncharted";

/** Which side a fan has pinned. The next pull only spins the other reel. */
export type SpinLock = "speaker" | "show" | null;

export interface SpinSource {
  publisher: string;
  title: string;
  url: string;
  /** ISO date of the page, when known. */
  date?: string;
}

export interface SpinCard {
  speakerKey: string;
  showKey: string;
  verdict: Verdict;
  /** The in-your-face line. Seven words or fewer. */
  headline: string;
  /** One sentence of why. Never more. */
  line: string;
  sources: SpinSource[];
  /** Set when this pairing is already a live nomination (a jackpot). */
  existing: { votes: number; href: string } | null;
  /** The lane this pairing lives in. */
  lane?: SpinLane;
  /** What happened, from the research, with a date. Backs the card's claim. */
  whyNow?: string;
  /** Three ready-made posts, written with the card, so sharing starts with something specific. */
  share?: { hype: string; ask: string; direct: string };
  /** handwritten: the original verified set. real: a live nomination. researched: written by the research prompt. */
  origin?: "handwritten" | "real" | "researched";
  promptVersion?: string;
  createdAt?: string;
}

/** A card with its two sides resolved, which is what the arena renders. */
export interface SpinLanding {
  id: string;
  card: SpinCard;
  speaker: SpinSpeaker;
  show: SpinShow;
}

/**
 * Where the machine is in one pull.
 *
 *  idle       attract mode, SPIN is the only control
 *  spinning   both reels running
 *  leftLocked the person has landed, the show is still spinning
 *  locked     both landed, the seam fires
 *  stamp      the verdict word owns the screen
 *  reveal     headline, one sentence, sources, the two verdict buttons
 *  voice      the yes is counted; say why, in words or on camera
 *  yes        the celebration beat after a why was sent
 *  pledge     put money behind it: an amount and a cause, one tap
 *  pledged    the celebration beat after a pledge
 *  share      the card, a message, people to tag, the socials
 *  summary    every yes of the session, and the way back into the loop
 *
 * After a yes the steps run in one line: voice, pledge, share, summary (pledge
 * only while `PLEDGE_STEP_ENABLED` is on). Each one can be skipped forward, and
 * SPIN is an escape from any of them.
 */
export type SpinPhase =
  | "idle"
  | "spinning"
  | "leftLocked"
  | "locked"
  | "stamp"
  | "reveal"
  | "voice"
  | "yes"
  | "pledge"
  | "pledged"
  | "share"
  | "summary";

/** A simulated pledge: nothing is charged and nothing is stored beyond the tab. */
export interface SpinPledge {
  /** Whole US dollars. */
  amount: number;
  /** every.org slug of the cause it is directed to. */
  causeSlug: string;
}

/** A clip the fan recorded on say-why, held in the tab until the vote lands and it uploads against it. */
export interface SpinRecording {
  blob: Blob;
  mediaType: "video" | "audio";
}

/** One yes, and everything the fan did with it afterwards. The summary is a list of these. */
export interface SpinVote {
  landing: SpinLanding;
  comment: string;
  recorded: boolean;
  /** The clip itself, uploaded once the vote has a signature to attach it to. */
  recording: SpinRecording | null;
  pledge: SpinPledge | null;
  /** Platforms the fan shared it to, in order. */
  shared: string[];
}

export interface SpinDecision {
  landingId: string;
  action: "yes" | "no";
  /** What the fan added after a yes. Empty when they spun straight on. */
  comment: string;
  recorded: boolean;
}
