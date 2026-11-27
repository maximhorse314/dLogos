import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import type { NominationActivity } from "@/lib/nomination/activityTypes";
import type { ExploreNomination } from "@/lib/explore/types";
import type { NominationCounts, PodcastCounts, SpeakerCounts } from "@/services/discovery";
import { liveBatch } from "../../lib/liveBatch";
import { rethrowNextErrors } from "../../lib/loaderUtils";
import { liveNominationActivity, liveNominationCounts, livePodcastCounts, liveSpeakerCounts, liveTopicVotes } from "../../lib/discovery";
import { formatCount } from "../../lib/browseLogic";
import { TextBone } from "../../primitives/SectionSkeleton";
import { NominationCardStats, NominationCardStatsSkeleton, NominationCardTicker, NominationCardTickerSkeleton } from "../nominationCard/NominationCard";
import { PodcastGridFacts, PodcastGridFactsSkeleton, SpeakerGridFacts, SpeakerGridFactsSkeleton } from "./GridCards";
import {
  PodcastRailFacts,
  PodcastRailFactsSkeleton,
  podcastRailFactLines,
  QuestionVotes,
  SpeakerRailFacts,
  SpeakerRailFactsSkeleton,
  speakerRailFactLines,
} from "./RailCards";

/**
 * THE LIVE NUMBERS ON A DISCOVERY CARD (docs/playbooks/caching.md §4: lists built at deploy,
 * counts live). Each card's numbers are their own hole: `connection()` first, then the card's key
 * through a request-scoped batch (`liveBatch`), so a page of holes is a few reads. Each hole has a
 * skeleton of its lines. When a count read fails, the counts are the ones the list was built with
 * (the tickers still read live).
 *
 * A nomination card's counts and its ticker are two holes on two reads (the counts, one grouped
 * statement; the tickers, the activity feed over every card's shows and people, the page's slowest
 * read), started in the same wave: a count never waits for the tickers, and a region that shows only
 * counts (the closer's "N want this") asks nothing of the ticker read.
 */

async function settle<T>(what: string, read: Promise<T>, empty: T): Promise<T> {
  try {
    return await read;
  } catch (error) {
    rethrowNextErrors(error);
    console.error(`[live] ${what} failed`, error);
    return empty;
  }
}

type NominationTicker = { activity: NominationActivity[]; asOf: string };
type NominationRef = { podcastId: string; nomineeProfileId: string; xHandle: string };
const nominationRefKey = (k: NominationRef) => `${k.podcastId}:${k.nomineeProfileId}`;

/** Each nomination's counts (null when the read failed: the built ones stand). */
const nominationCounts = liveBatch<NominationRef, NominationCounts | null>(nominationRefKey, async (keys) => {
  const counts = await settle("nomination counts", liveNominationCounts(keys), null);
  return new Map(keys.map((k) => [nominationRefKey(k), counts ? (counts.get(nominationRefKey(k)) ?? { votes: 0, votes7d: 0, votes30d: 0 }) : null]));
});

/** Each nomination card's ticker lines (none when the read failed). */
const nominationTickers = liveBatch<NominationRef, NominationTicker>(nominationRefKey, async (keys) => {
  const asOf = new Date().toISOString();
  const activity = await settle("nomination activity", liveNominationActivity(keys), new Map<string, NominationActivity[]>());
  return new Map(keys.map((k) => [nominationRefKey(k), { activity: activity.get(nominationRefKey(k)) ?? [], asOf }]));
});

const podcastLive = liveBatch<string, PodcastCounts | null>(
  (id) => id,
  async (ids) => {
    const counts = await settle("podcast counts", livePodcastCounts(ids), null);
    return new Map(ids.map((id) => [id, counts ? (counts.get(id) ?? { nominations: 0, votes: 0, votes30d: 0 }) : null]));
  },
);

const speakerLive = liveBatch<string, SpeakerCounts | null>(
  (id) => id,
  async (ids) => {
    const counts = await settle("speaker counts", liveSpeakerCounts(ids), null);
    return new Map(ids.map((id) => [id, counts ? (counts.get(id) ?? { podcasts: 0, votes: 0, votes7d: 0, votes30d: 0 }) : null]));
  },
);

const topicLive = liveBatch<string, number | null>(
  (id) => id,
  async (ids) => {
    const counts = await settle("topic votes", liveTopicVotes(ids), null);
    return new Map(ids.map((id) => [id, counts ? (counts.get(id) ?? 0) : null]));
  },
);

// ─── Nomination cards ───────────────────────────────────────────────────────

type NominationDisplay = {
  /** Which count the card states: all time (grids, the closer) or the last 30 days (rising rails). */
  window?: "all" | "30d";
  size?: "grid" | "rail";
  voteWord?: string;
  voteSuffix?: string;
  voteLeadLabel?: string;
  pledgingUi: boolean;
};

/** What a nomination's live hole needs: its key and the numbers it was built with. */
export type LiveNomination = Pick<ExploreNomination, "podcastId" | "nomineeProfileId" | "xHandle" | "votes" | "pledgeTotalCents" | "boostTotalCents">;

const refOf = (n: LiveNomination): NominationRef | null =>
  n.nomineeProfileId ? { podcastId: n.podcastId, nomineeProfileId: n.nomineeProfileId, xHandle: n.xHandle } : null;

async function readCounts(n: LiveNomination): Promise<NominationCounts | null | undefined> {
  await connection();
  const ref = refOf(n);
  return ref ? nominationCounts(ref) : undefined;
}

async function readTicker(n: LiveNomination): Promise<NominationTicker | undefined> {
  await connection();
  const ref = refOf(n);
  return ref ? nominationTickers(ref) : undefined;
}

const votesOf = (n: LiveNomination, counts: NominationCounts | null | undefined, window: "all" | "30d" = "all") =>
  counts ? (window === "30d" ? counts.votes30d : counts.votes) : n.votes;

async function NominationStats({ n, display }: { n: LiveNomination; display: NominationDisplay }) {
  const counts = await readCounts(n);
  return (
    <NominationCardStats
      votes={votesOf(n, counts, display.window)}
      pledgeTotalCents={n.pledgeTotalCents}
      boostTotalCents={n.boostTotalCents}
      voteWord={display.voteWord ?? (display.size === "rail" ? "vote" : undefined)}
      voteSuffix={display.voteSuffix}
      voteLeadLabel={display.voteLeadLabel}
      pledgingUi={display.pledgingUi}
    />
  );
}

async function NominationTickerLines({ n, size }: { n: LiveNomination; size: NominationDisplay["size"] }) {
  const ticker = await readTicker(n);
  return <NominationCardTicker activity={ticker?.activity} activityAsOf={ticker?.asOf} size={size} />;
}

/** A nomination card's numbers and ticker, live: two holes, so the counts never wait for the ticker read. */
export function liveNominationNumbers(n: LiveNomination, display: NominationDisplay): ReactNode {
  return (
    <>
      <Suspense fallback={<NominationCardStatsSkeleton />}>
        <NominationStats n={n} display={display} />
      </Suspense>
      <Suspense fallback={<NominationCardTickerSkeleton size={display.size} />}>
        <NominationTickerLines n={n} size={display.size} />
      </Suspense>
    </>
  );
}

async function NominationVotes({ n }: { n: LiveNomination }) {
  return <strong>{formatCount(votesOf(n, await readCounts(n)))}</strong>;
}

/** A nomination's vote count alone (the closer's "N want this"), live: the counts read only. */
export function liveNominationVotes(n: LiveNomination): ReactNode {
  return (
    <Suspense fallback={<TextBone text="000" />}>
      <NominationVotes n={n} />
    </Suspense>
  );
}

// ─── Shows ──────────────────────────────────────────────────────────────────

type PodcastBuilt = { id: string; nominations: number; votes: number; votes30d: number };

/** Live counts of a show, or the built ones. */
async function readLivePodcast(p: PodcastBuilt): Promise<PodcastBuilt> {
  await connection();
  const live = await podcastLive(p.id);
  return live ? { id: p.id, ...live } : p;
}

async function PodcastGridNumbers({ p }: { p: PodcastBuilt }) {
  const live = await readLivePodcast(p);
  return <PodcastGridFacts nominations={live.nominations} votes={live.votes} />;
}

export function livePodcastGridFacts(p: PodcastBuilt): ReactNode {
  return (
    <Suspense fallback={<PodcastGridFactsSkeleton />}>
      <PodcastGridNumbers p={p} />
    </Suspense>
  );
}

async function PodcastRailNumbers({ p }: { p: PodcastBuilt }) {
  const live = await readLivePodcast(p);
  return <PodcastRailFacts nominations={live.nominations} votesMonth={live.votes30d} />;
}

export function livePodcastRailFacts(p: PodcastBuilt): ReactNode {
  return (
    <Suspense fallback={<PodcastRailFactsSkeleton monthLine={podcastRailFactLines(p) > 1} />}>
      <PodcastRailNumbers p={p} />
    </Suspense>
  );
}

// ─── People ─────────────────────────────────────────────────────────────────

type SpeakerBuilt = { id: string; podcasts?: number; votes: number; votes7d: number; votes30d: number };

/** Live counts of a person, or the built ones. */
async function readLiveSpeaker(sp: SpeakerBuilt): Promise<SpeakerBuilt> {
  await connection();
  const live = await speakerLive(sp.id);
  return live ? { id: sp.id, ...live } : sp;
}

async function SpeakerGridNumbers({ sp, followers }: { sp: SpeakerBuilt; followers: number }) {
  const live = await readLiveSpeaker(sp);
  return <SpeakerGridFacts votes={live.votes} votes7d={live.votes7d} followers={followers} />;
}

export function liveSpeakerGridFacts(sp: SpeakerBuilt, followers: number): ReactNode {
  return (
    <Suspense fallback={<SpeakerGridFactsSkeleton weekLine={sp.votes7d > 0} />}>
      <SpeakerGridNumbers sp={sp} followers={followers} />
    </Suspense>
  );
}

async function SpeakerRailNumbers({ sp }: { sp: SpeakerBuilt }) {
  const live = await readLiveSpeaker(sp);
  return <SpeakerRailFacts votes={live.votes} votesMonth={live.votes30d} />;
}

export function liveSpeakerRailFacts(sp: SpeakerBuilt): ReactNode {
  return (
    <Suspense fallback={<SpeakerRailFactsSkeleton lines={speakerRailFactLines(sp)} />}>
      <SpeakerRailNumbers sp={sp} />
    </Suspense>
  );
}

// ─── Questions ──────────────────────────────────────────────────────────────

async function QuestionUpvotes({ id, votes }: { id: string; votes: number }) {
  await connection();
  const live = await topicLive(id);
  return <QuestionVotes votes={live ?? votes} />;
}

export function liveQuestionVotes(q: { id: string; votes: number }): ReactNode {
  return (
    <Suspense fallback={<TextBone text="00 upvotes" />}>
      <QuestionUpvotes id={q.id} votes={q.votes} />
    </Suspense>
  );
}
