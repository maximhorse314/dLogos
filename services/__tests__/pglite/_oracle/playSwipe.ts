// FROZEN ORACLE (2026-10-21): see playScope.ts.
import { inArray } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { categoryDomainOf } from "@/constants/categories";
import { rankNominations, type RankedNomination } from "@/services/discovery";
import { largestAvatar } from "@/lib/swipe/swipeLogic";
import { newPairingRooms } from "@/lib/swipe/newPairings";
import type { SwipeDeckData, SwipeRoomData, SwipeScope } from "@/lib/swipe/types";
import { loadSpinScope } from "./playScope";

/**
 * THE SWIPE DECK: the site's nominations as rooms (/swipe), or one show's or one person's (a page's
 * deck), every number from the discovery ranking. A thin page deck is topped up with new pairings
 * for that show or person (its Spin), so the deck never ends after a handful of cards and never
 * shows a card from elsewhere. Images ship as SOURCE URLs: the vote target and the share cards
 * proxy them themselves (proxying twice 404s, g67).
 */

const TOP = 90;
const WEEK = 60;
const NEWEST = 40;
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

export async function loadSwipeDeck(db: Db, scope: SwipeScope = {}): Promise<SwipeDeckData> {
  const filter = { podcastId: scope.podcastId, nomineeProfileId: scope.nomineeProfileId };
  const [top, week, newest] = await Promise.all([
    rankNominations(db, { ...filter, limit: TOP }),
    rankNominations(db, { ...filter, windowDays: 7, limit: WEEK }),
    rankNominations(db, { ...filter, sort: "newest", limit: NEWEST }),
  ]);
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

  if (rooms.length < FILL_BELOW && (scope.podcastId || scope.nomineeProfileId)) {
    const spin = await loadSpinScope(db, scope.podcastId ? { podcastId: scope.podcastId } : { profileId: scope.nomineeProfileId as string });
    const fresh = spin ? newPairingRooms(spin, scope.nomineeProfileId ?? null).filter((r) => !seen.has(r.id)) : [];
    const extra = fresh.slice(0, Math.max(0, FILL_TO - rooms.length));
    // A podcast page's new guests need their profile ids for the already-voted read.
    const slugs = extra.filter((r) => !r.nomineeProfileId).map((r) => r.nomineeSlug);
    const ids = slugs.length
      ? new Map((await db.select({ id: profiles.id, slug: profiles.slug }).from(profiles).where(inArray(profiles.slug, slugs))).map((p) => [p.slug as string, p.id]))
      : new Map<string, string>();
    extra.forEach((r) => add({ ...r, nomineeProfileId: r.nomineeProfileId ?? ids.get(r.nomineeSlug) ?? null }));
  }

  return { rooms, asOf: new Date().toISOString() };
}
