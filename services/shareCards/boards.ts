import type { Db } from "@/db/client";
import { listPodcastNominations, listSpeakerNominations, type NominationListRow, type NominationListSignature } from "@/services/nominations";
import { resolvePersonImage, resolveShowImage } from "@/lib/share-templates/shared/resolve";
import type { FanMark, PodcastCardData, SpeakerBoardStanding, SpeakerCardData, SpeakerMomentumData } from "@/lib/share-templates/shared/types";

/**
 * The global cards' live facts, read from `services/nominations`' lists: a show's board, a
 * person's shows, their standing on their top show, and their windowed momentum. Shared by the
 * server's draw (`draw/facts.ts`) and the Admin Hub's gallery (its facts action). Every count is a
 * read or stays null, never a guessed 0; a person is keyed by their profile id.
 */

/** How many voters the crowd families draw before the rest becomes a count. */
export const RECENT_VOTERS_MAX = 5;
/** The board rows the WALL family can draw (the leaderboard draws 3 of them). */
export const BOARD_TOP_GUESTS = 8;
/** The list read's ceiling: a bigger board leaves its sum unknown rather than under-counted. */
const BOARD_MAX = 500;

export interface PickedPodcast {
  id: string;
  name: string;
  image: string | null;
}

export interface PickedSpeaker {
  /** The person's profile id. */
  id: string;
  name: string;
  image: string | null;
}

/**
 * A public signature as a fan mark, or null for a person who did not choose to be drawn: an
 * anonymous signer (a synthetic display name) or a nameless one. List rows are public only.
 */
export function fanFromSignature(sig: NominationListSignature): FanMark | null {
  const name = sig.name.trim();
  if (!name || /^anonymous[_\d]/i.test(name) || name.toLowerCase() === "supporter") return null;
  return { name, imageUrl: resolvePersonImage(sig.signer?.imageUrl ?? null), slug: sig.signer?.slug ?? null };
}

/** The most recent public voters across rows, deduped by signer, newest first. */
export function recentVotersFrom(rows: NominationListRow[], max = RECENT_VOTERS_MAX): FanMark[] {
  const seen = new Set<string>();
  const out: Array<{ fan: FanMark; at: string }> = [];
  for (const row of rows) {
    for (const sig of row.signatures ?? []) {
      const fan = fanFromSignature(sig);
      if (!fan) continue;
      const key = sig.signer?.id ?? fan.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ fan, at: sig.createdAt ?? "" });
    }
  }
  out.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return out.slice(0, max).map((o) => o.fan);
}

const showMark = (row: NominationListRow) => ({ name: row.podcast.name || "Show", imageUrl: resolveShowImage(row.podcast.imageUrl) });
const sum = (rows: NominationListRow[], pick: (r: NominationListRow) => number) => rows.reduce((s, r) => s + pick(r), 0);

/** A show's board: guests nominated, votes summed (when the whole board was read), the top guests and recent voters. */
export async function podcastCardFacts(db: Db, pick: PickedPodcast): Promise<PodcastCardData> {
  const [board, top] = await Promise.all([
    listPodcastNominations(db, { podcastId: pick.id, sort: "votes", limit: BOARD_MAX }),
    listPodcastNominations(db, { podcastId: pick.id, sort: "votes", limit: BOARD_TOP_GUESTS, include: { signatures: 3 } }),
  ]);
  return {
    podcast: { name: pick.name, imageUrl: pick.image },
    nominationsCount: board.total,
    votesTotal: board.rows.length === board.total ? sum(board.rows, (r) => r.votes) : null,
    topGuests: top.rows.map((r) => ({ guest: { name: r.nominee.name || "Guest", imageUrl: resolvePersonImage(r.nominee.imageUrl) }, votes: r.votes })),
    recentVoters: recentVotersFrom(top.rows),
  };
}

/** Where the person stands on one show's board: its leading guest (by profile id) and how many guests it has. */
async function standingOn(db: Db, personId: string, podcastId: string): Promise<SpeakerBoardStanding | null> {
  const { rows, total } = await listPodcastNominations(db, { podcastId, sort: "votes", limit: 1 });
  return rows[0] ? { isTopGuest: rows[0].nominee.id === personId, guestCount: total } : null;
}

/** A person's shows: how many, their votes, the top three (the first with its board standing) and recent voters. */
export async function speakerCardFacts(db: Db, pick: PickedSpeaker): Promise<SpeakerCardData> {
  const { rows, total } = await listSpeakerNominations(db, { nomineeProfileId: pick.id, sort: "votes", limit: 50, include: { signatures: 3 } });
  const top = rows.slice(0, 3);
  const standing = top[0] ? await standingOn(db, pick.id, top[0].podcast.id) : null;
  return {
    speaker: { name: pick.name, imageUrl: pick.image },
    showsCount: total,
    // A sum over no rows is not a measured zero.
    votesTotal: rows.length ? sum(rows, (r) => r.votes) : null,
    topShows: top.map((r, i) => ({ show: showMark(r), votes: r.votes, board: i === 0 ? standing : null })),
    recentVoters: recentVotersFrom(rows),
  };
}

/** A person's momentum: signatures on each of their shows inside the window, summed (unknown when not every show was read). */
export async function speakerMomentumFacts(db: Db, pick: PickedSpeaker & { windowDays: number }): Promise<SpeakerMomentumData> {
  const { rows, total } = await listSpeakerNominations(db, { nomineeProfileId: pick.id, sort: "recent", recentDays: pick.windowDays, limit: 50 });
  const complete = rows.length === total;
  return {
    speaker: { name: pick.name, imageUrl: pick.image },
    windowDays: pick.windowDays,
    votesInWindow: complete ? sum(rows, (r) => r.recentVotes) : null,
    votesTotal: rows.length ? sum(rows, (r) => r.votes) : null,
    showsCount: total,
    topShowsInWindow: complete
      ? rows
          .filter((r) => r.recentVotes > 0)
          .slice(0, 3)
          .map((r) => ({ show: showMark(r), votes: r.recentVotes }))
      : [],
  };
}
