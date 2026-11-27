import { categoryDomainOf } from "@/constants/categories";
import type { Db } from "@/db/client";
import { listRecommendedNominations, type RankedNomination } from "@/services/discovery";
import { largestAvatar } from "@/lib/swipe/swipeLogic";
import { newPairingRooms } from "@/lib/swipe/newPairings";
import type { SwipeDeckData, SwipeRoomData } from "@/lib/swipe/types";
import type { SpinScopeData } from "@/lib/spin/scopeLogic";

/**
 * THE SWIPE DECK: the site's nominations as rooms (/swipe), or one show's or one person's (a page's
 * deck), every number from the discovery ranking. A thin page deck is topped up with new pairings
 * for that show or person (its Spin), so the deck never ends after a handful of cards and never
 * shows a card from elsewhere. Images ship as SOURCE URLs: the vote target and the share cards
 * proxy them themselves (proxying twice 404s, g67).
 */

export const SWIPE_TOP = 90;
export const SWIPE_WEEK = 60;
export const SWIPE_NEWEST = 40;
/** A page's deck this thin gets topped up with new pairings for the page... */
const FILL_BELOW = 12;
/** ...to about this many rooms. */
const FILL_TO = 30;

function toRoom(row: RankedNomination, week: ReadonlyMap<string, number>, fresh: boolean): SwipeRoomData | null {
  // A vote is keyed on both slugs, so a row missing either cannot take one.
  if (!row.nominee.slug || !row.podcast.slug) return null;
  const id = `${row.podcast.id}:${row.nominee.slug}`;
  return {
    id,
    podcastId: row.podcast.id,
    podcastSlug: row.podcast.slug,
    show: row.podcast.name,
    showImageRaw: row.podcast.imageUrl ?? null,
    guest: row.nominee.name,
    guestImageRaw: largestAvatar(row.nominee.imageUrl),
    nomineeSlug: row.nominee.slug,
    nomineeProfileId: row.nominee.id,
    xHandle: row.nominee.xHandle,
    votes: row.votes,
    votes7d: week.get(id) ?? 0,
    domains: Array.from(new Set(row.podcast.categories.map(categoryDomainOf).filter((d): d is string => d !== null))),
    fresh,
  };
}

/** A deck's room for each pairing it is topped up with (its Spin's new pairings) and their nominees' profile ids. */
export interface SwipeFill {
  spin: SpinScopeData | null;
  /** The page's person (a speaker page), else null. */
  nomineeProfileId: string | null;
  /** A new pairing's nominee profile id by slug (`PoolLookup.profileIds`). */
  profileIds: ReadonlyMap<string, string>;
}

/**
 * A deck from its reads (`services/spin/play.ts`): the subject's nominations by votes (`SWIPE_TOP`),
 * over the last week (`SWIPE_WEEK`) and newest first (`SWIPE_NEWEST`), topped up from `fill()` (a page's
 * deck only) when it is thin.
 */
export function swipeDeckOf(top: RankedNomination[], week: RankedNomination[], newest: RankedNomination[], fill: (() => SwipeFill) | null): SwipeDeckData {
  const weekById = new Map(week.filter((w) => w.nominee.slug).map((w) => [`${w.podcast.id}:${w.nominee.slug}`, w.votes]));

  const seen = new Set<string>();
  const rooms: SwipeRoomData[] = [];
  const add = (room: SwipeRoomData | null) => {
    if (!room || seen.has(room.id)) return;
    seen.add(room.id);
    rooms.push(room);
  };
  top.forEach((r) => add(toRoom(r, weekById, false)));
  newest.forEach((r) => add(toRoom(r, weekById, true)));

  if (rooms.length < FILL_BELOW && fill) {
    const { spin, nomineeProfileId, profileIds } = fill();
    const fresh = spin ? newPairingRooms(spin, nomineeProfileId).filter((r) => !seen.has(r.id)) : [];
    const extra = fresh.slice(0, Math.max(0, FILL_TO - rooms.length));
    // A podcast page's new guests need their profile ids for the already-voted read.
    extra.forEach((r) => add({ ...r, nomineeProfileId: r.nomineeProfileId ?? profileIds.get(r.nomineeSlug) ?? null }));
  }

  return { rooms, asOf: new Date().toISOString() };
}

/**
 * Rooms for a fan's own picks (onboarding's deck): the nominations personalized to the shows and people they just
 * followed (`listRecommendedNominations`, pairings of a picked show and a picked person first; hidden ones left out in
 * SQL). The caller puts them ahead of the site's deck (`picksFirst`), which supplies the week's votes.
 */
export async function listPickRooms(
  db: Db,
  { podcastIds, xHandles, limit = 30 }: { podcastIds: readonly string[]; xHandles: readonly string[]; limit?: number },
): Promise<SwipeRoomData[]> {
  if (podcastIds.length === 0 && xHandles.length === 0) return [];
  const ranked = await listRecommendedNominations(db, { podcastIds, xHandles, limit });
  const noWeek = new Map<string, number>();
  return ranked.map((row) => toRoom(row, noWeek, false)).filter((room): room is SwipeRoomData => room !== null);
}
