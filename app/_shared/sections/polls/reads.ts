import { cacheLife } from "next/cache";
import type { Db } from "@/db/client";
import { callService } from "@/lib/services/callService";
import { renderableImage } from "@/lib/images/renderable";
import {
  countPollBoardVotes,
  countPollPageVotes,
  countPollVotes,
  getPollPageViewerVotes,
  getPublicPoll,
  getViewerVotes,
  listPublicPolls,
  listRelatedPolls,
  type Poll,
  type PollCounts,
  type PollVoterKey,
} from "@/services/polls";
import { MISS_LIFE, nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { slimPoll } from "./slim";

/**
 * THE POLLS' READS, ONE ENTRY POINT: `services/polls` on Drizzle, through `callService`.
 *
 * - The board, a poll and its related polls are in the daily tier (`cacheLife("daily")`): built
 *   at deploy, refreshed once a day, so a new poll shows within a day. Their counts are as of
 *   the build; the pages' live holes (`livePollNumbers`) carry the current ones.
 * - Counts and the viewer's own votes are per request. The vote is `castVote` in `actions.ts`.
 * - A poll's page reads by its slug alone, each read one statement (`services/polls`): the poll, its
 *   related polls, the live counts and the viewer's votes, so none waits for another (one wave).
 *
 * Images come out render-ready (`renderableImage`: the proxy's URL unwrapped), so a card draws
 * the source with `next/image`.
 */

/** One service read through `callService` (an unexpected failure is reported there). */
async function run<T>(read: (db: Db) => Promise<T>): Promise<T> {
  return (await callService((db: Db) => read(db), undefined)).data;
}

const LOG = { page: "polls" };

function direct(poll: Poll): Poll {
  return {
    ...slimPoll(poll),
    subject: poll.subject ? { ...poll.subject, image: renderableImage(poll.subject.image, poll.subject.shape) } : null,
    voters: poll.voters?.map((v) => ({ ...v, image: renderableImage(v.image, "person") })),
  };
}

/** The most polls the /polls board shows (its skeleton has a slot for each). */
export const POLLS_BOARD_LIMIT = 48;

/** Public polls by votes, then newest, uncached: the board's read, and the saved poll page's pick. Throws on failure. */
export async function readPublicPolls(limit: number): Promise<Poll[]> {
  return run((db) => listPublicPolls(db, { limit }));
}

export async function pollsBoardCached(): Promise<Poll[] | null> {
  "use cache";
  cacheLife("daily");
  return nullOnFailure("board", async () => (await readPublicPolls(POLLS_BOARD_LIMIT)).map(direct), LOG);
}

/**
 * A public poll by slug (`poll: null` for a miss), or `null` when the read failed: held a day when
 * found; a miss `MISS_LIFE` (never a day-long 404, yet kept through a prerender); a failure seconds
 * (`nullOnFailure`, docs/playbooks/caching.md §1).
 */
export async function pollBySlugCached(slug: string): Promise<{ poll: Poll | null } | null> {
  "use cache";
  const read = await nullOnFailure(
    "poll",
    async () => {
      const poll = await run((db) => getPublicPoll(db, slug));
      return { poll: poll ? direct(poll) : null };
    },
    { ...LOG, slug },
  );
  if (read?.poll) cacheLife("daily");
  else if (read) cacheLife(MISS_LIFE);
  return read;
}

/** A poll page's related polls by the poll's slug (up to three others on its subject; none for a miss), or `null` when the read failed. */
export async function relatedPollsCached(slug: string): Promise<Poll[] | null> {
  "use cache";
  cacheLife("daily");
  return nullOnFailure("related", async () => (await run((db) => listRelatedPolls(db, slug))).map(direct), { ...LOG, slug });
}

export interface PollNumbers {
  /** pollId → its votes and each option's. */
  counts: Record<string, { votes: number; options: Record<string, number> }>;
  /** pollId → the option this viewer picked. */
  votes: Record<string, string>;
}

const countsOf = (counts: PollCounts) => Object.fromEntries(counts);

/** The current counts for these polls and, for a known voter, their own votes. Per request. */
export async function livePollNumbers(pollIds: string[], voter: PollVoterKey): Promise<PollNumbers> {
  if (pollIds.length === 0) return { counts: {}, votes: {} };
  const [counts, votes] = await Promise.all([
    run((db) => countPollVotes(db, pollIds)),
    run((db) => getViewerVotes(db, pollIds, voter)),
  ]);
  return { counts: countsOf(counts), votes: Object.fromEntries(votes) };
}

/** The /polls board's current counts by the board's rule (its top `POLLS_BOARD_LIMIT` now), one statement. Per request; throws on failure. */
export async function livePollBoardNumbers(): Promise<PollNumbers> {
  return { counts: countsOf(await run((db) => countPollBoardVotes(db, POLLS_BOARD_LIMIT))), votes: {} };
}

/** A poll page's current counts by its slug (the poll's and its related polls'), one statement. Per request; throws on failure. */
export async function livePollPageNumbers(slug: string): Promise<PollNumbers> {
  return { counts: countsOf(await run((db) => countPollPageVotes(db, slug))), votes: {} };
}

/** A signed-in viewer's own votes on a poll's page by its slug (the poll and its related polls), one statement. Throws on failure. */
export async function viewerPollPageVotes(slug: string, profileId: string): Promise<Record<string, string>> {
  return Object.fromEntries(await run((db) => getPollPageViewerVotes(db, slug, profileId)));
}

