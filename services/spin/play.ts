import { eq, type SQL } from "drizzle-orm";
import { podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, jsonOne, jsonRows, runBundle, type IdRef } from "@/db/bundle";
import { rankedJson, toRankedNomination, type RankNominationsQuery } from "@/services/discovery/rankings";
import type { RankedNomination } from "@/services/discovery/types";
import { hiddenPairsQuery, toHiddenPair } from "@/services/nominations/hidden";
import type { HiddenPair } from "@/services/nominations/types";
import { spinShows, spinSpeakers } from "@/lib/spin/data";
import type { SpinScopeData } from "@/lib/spin/scopeLogic";
import type { SwipeDeckData, SwipeScope } from "@/lib/swipe/types";
import { poolLookupColumns, repointSides, toPoolLookup } from "./pool";
import { REAL_READ, WEEK_READ, spinScopeOfPodcast, spinScopeOfSpeaker, type PoolSides, type SpinPodcastRow, type SpinProfileRow } from "./scope";
import { SWIPE_NEWEST, SWIPE_TOP, SWIPE_WEEK, swipeDeckOf } from "./swipe";

/**
 * A PAGE'S PLAY READS IN ONE STATEMENT (docs/playbooks/services.md §4): its Spin (the subject's row, its
 * nominations by votes and over the last week, the pool as it exists here) and its Swipe deck (the same
 * rankings cut to the deck's sizes, its newest nominations, and the top-up from the Spin for a thin
 * deck), for a show (`podcastId`) or a person (`profileId`), each an `IdRef` (a page passes its slug's
 * lookup), or the whole site's deck (no subject). The rankings are `rankNominationsQuery`; the pool
 * lookup is `poolLookupColumns`, read only when this instance's copy is older than ten minutes; the
 * hidden pairs (`hiddenPairsQuery`) on request, for a page's filter. Columns + mapper (`playColumns`,
 * `toPlay`) for a page bundle; `readPlay` runs them alone; `loadSpinScope` and `loadSwipeDeck` are its
 * runners.
 */

export interface PlaySubject {
  /** A show's page: the show held on its Spin, its nominations on its deck. */
  podcastId?: IdRef;
  /** A person's page (or, with `podcastId`, a nomination's deck). */
  profileId?: IdRef;
}

export interface PlayParts {
  /** The subject's Spin (needs a subject). */
  spin: boolean;
  /** The deck. */
  swipe: boolean;
  /** Every hidden pair, for the caller's filter. */
  hidden?: boolean;
}

export interface Play {
  spin: SpinScopeData | null;
  swipe: SwipeDeckData | null;
  hidden: HiddenPair[] | null;
}

/** The pool as it exists in this database, re-read at most every ten minutes per server instance. */
const LOOKUP_TTL_MS = 10 * 60 * 1000;
const POOL = { speakers: spinSpeakers, shows: spinShows };
let sidesCache: { at: number; sides: PoolSides; profileIds: ReadonlyMap<string, string> } | null = null;
const freshSides = () => (sidesCache && Date.now() - sidesCache.at < LOOKUP_TTL_MS ? sidesCache : null);

/** The show's row its Spin pins. */
export const spinPodcastQuery = (db: Db, podcastId: IdRef) =>
  db
    .select(jsonFields({ id: podcasts.id, slug: podcasts.slug, name: podcasts.name, host: podcasts.host, image_url: podcasts.imageUrl, itunes_id: podcasts.itunesId, categories: podcasts.categories }))
    .from(podcasts)
    .where(eq(podcasts.id, podcastId))
    .limit(1);

/** The person's row their Spin pins. */
export const spinProfileQuery = (db: Db, profileId: IdRef) =>
  db
    .select(
      jsonFields({
        id: profiles.id,
        slug: profiles.slug,
        first_name: profiles.firstName,
        last_name: profiles.lastName,
        username: profiles.username,
        image_url: profiles.imageUrl,
        x_handle: profiles.xHandle,
        categories: profiles.categories,
      }),
    )
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);

/** The Spin's subject: the show when there is one, else the person. */
const spinSubject = (s: PlaySubject): { podcastId: IdRef } | { profileId: IdRef } | null =>
  s.podcastId ? { podcastId: s.podcastId } : s.profileId ? { profileId: s.profileId } : null;

/** A deck by one subject reuses its Spin's rankings (the same order, cut shorter); a pair's deck reads its own. */
const sharesRankings = (s: PlaySubject) => !(s.podcastId && s.profileId);

/** The play reads as bundle columns (`play_*`, `pool_*`). `lookup`: read the pool lookup in the statement (this instance's copy is stale). */
export function playColumns(db: Db, subject: PlaySubject, parts: PlayParts, lookup = !freshSides()): Record<string, SQL> {
  const spin = spinSubject(subject);
  const deck: Pick<RankNominationsQuery, "podcastId" | "nomineeProfileId"> = { podcastId: subject.podcastId, nomineeProfileId: subject.profileId };
  const cols: Record<string, SQL> = {};
  // A subject's Spin rankings: the Spin itself, and the deck's top-up (and, cut, its rankings).
  if (spin && (parts.spin || parts.swipe)) {
    const by = "podcastId" in spin ? { podcastId: spin.podcastId } : { nomineeProfileId: spin.profileId };
    cols.play_subject = "podcastId" in spin ? jsonOne(spinPodcastQuery(db, spin.podcastId)) : jsonOne(spinProfileQuery(db, spin.profileId));
    cols.play_top = rankedJson.nominations(db, { ...by, sort: "votes", limit: REAL_READ });
    cols.play_week = rankedJson.nominations(db, { ...by, sort: "votes", windowDays: 7, limit: WEEK_READ });
    if (lookup) Object.assign(cols, poolLookupColumns(db, POOL));
  }
  if (parts.swipe) {
    if (!spin || !sharesRankings(subject)) {
      cols.play_deck_top = rankedJson.nominations(db, { ...deck, limit: SWIPE_TOP });
      cols.play_deck_week = rankedJson.nominations(db, { ...deck, windowDays: 7, limit: SWIPE_WEEK });
    }
    cols.play_deck_newest = rankedJson.nominations(db, { ...deck, sort: "newest", limit: SWIPE_NEWEST });
  }
  if (parts.hidden) cols.play_hidden = jsonRows(hiddenPairsQuery(db));
  return cols;
}

/** The pool here: the statement's lookup when it read one (kept for ten minutes), else this instance's copy. */
function sidesFrom(raw: Record<string, unknown>): { sides: PoolSides; profileIds: ReadonlyMap<string, string> } {
  const kept = freshSides();
  if (kept && !Object.keys(raw).some((key) => key.startsWith("pool_"))) return kept;
  const lookup = toPoolLookup(raw);
  sidesCache = { at: Date.now(), sides: repointSides(POOL, lookup), profileIds: lookup.profileIds };
  return sidesCache;
}

type RawRanked = Parameters<typeof toRankedNomination>[0];
const ranked = (raw: Record<string, unknown>, key: string): RankedNomination[] => ((raw[key] as RawRanked[] | null) ?? []).map(toRankedNomination);

/** `playColumns`' answer: the Spin, the deck (topped up from the Spin when thin) and the hidden pairs, as their runners return them. */
export function toPlay(raw: Record<string, unknown>, subject: PlaySubject, parts: PlayParts): Play {
  const spinOf = spinSubject(subject);
  let spin: SpinScopeData | null | undefined;
  const scope = (): SpinScopeData | null => {
    if (spin !== undefined) return spin;
    if (!spinOf) return (spin = null);
    const { sides } = sidesFrom(raw);
    const top = ranked(raw, "play_top");
    const week = ranked(raw, "play_week");
    spin =
      "podcastId" in spinOf
        ? spinScopeOfPodcast(raw.play_subject as SpinPodcastRow | null, top, week, sides)
        : spinScopeOfSpeaker(raw.play_subject as SpinProfileRow | null, top, week, sides);
    return spin;
  };
  let swipe: SwipeDeckData | null = null;
  if (parts.swipe) {
    const shared = Boolean(spinOf) && sharesRankings(subject);
    const top = shared ? ranked(raw, "play_top").slice(0, SWIPE_TOP) : ranked(raw, "play_deck_top");
    const week = shared ? ranked(raw, "play_week").slice(0, SWIPE_WEEK) : ranked(raw, "play_deck_week");
    const person = spinOf && "profileId" in spinOf ? ((raw.play_subject as SpinProfileRow | null)?.id ?? null) : null;
    const fill = spinOf ? () => ({ spin: scope(), nomineeProfileId: person, profileIds: sidesFrom(raw).profileIds }) : null;
    swipe = swipeDeckOf(top, week, ranked(raw, "play_deck_newest"), fill);
  }
  return {
    spin: parts.spin ? scope() : null,
    swipe,
    hidden: parts.hidden ? ((raw.play_hidden as Parameters<typeof toHiddenPair>[0][] | null) ?? []).map(toHiddenPair) : null,
  };
}

/** The play reads alone: one statement. */
export async function readPlay(db: Db, subject: PlaySubject, parts: PlayParts): Promise<Play> {
  const raw = (await runBundle(db, playColumns(db, subject, parts))) as Record<string, unknown>;
  return toPlay(raw, subject, parts);
}

/**
 * A page's own Spin: one show's (`podcastId`, the show held) or one person's (`profileId`, the
 * person held). Null when the subject has no page. One statement.
 */
export async function loadSpinScope(db: Db, subject: { podcastId: string } | { profileId: string }): Promise<SpinScopeData | null> {
  return (await readPlay(db, subject, { spin: true, swipe: false })).spin;
}

/** The site's deck (`{}`), or a page's own (`podcastId` or `nomineeProfileId`): one statement. */
export async function loadSwipeDeck(db: Db, scope: SwipeScope = {}): Promise<SwipeDeckData> {
  const { swipe } = await readPlay(db, { podcastId: scope.podcastId, profileId: scope.nomineeProfileId }, { spin: false, swipe: true });
  return swipe as SwipeDeckData;
}
