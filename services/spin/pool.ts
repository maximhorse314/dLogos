import { inArray, type SQL } from "drizzle-orm";
import { podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonFields, jsonRows, runBundle } from "@/db/bundle";
import { toHandle } from "@/services/profiles/identity";
import type { SpinCard, SpinShow, SpinSpeaker } from "@/lib/spin/types";

/**
 * The pool, pointed at whichever dLogos database this deploy reads.
 *
 * The committed pool is built from PRODUCTION: every show and person carries
 * its production id and slug. Staging holds the same shows and people under
 * different ids and slugs, so on testnet, a preview or localhost every vote
 * would 404 ("Nominee not found") and every room would read as empty.
 *
 * Two keys are shared across databases: a show's Apple Podcasts id and a
 * person's X handle. On any database that is not the pool's own, this re-points
 * each side through those keys and keeps a small, fully working test set:
 * TEST_POOL_SIZE pairings whose person and show both exist there. On
 * production nearly every id is already present, so the pool passes through
 * untouched.
 */

export interface SpinPool {
  speakers: SpinSpeaker[];
  shows: SpinShow[];
  cards: SpinCard[];
}

export interface PoolForDatabase extends SpinPool {
  /** True when the pool was re-pointed at a database other than the one it was built from. */
  testPool: boolean;
}

/** What the current database holds, read once in a few batched queries (loadPoolForDatabase). */
export interface PoolLookup {
  /** Pool show ids that exist here as-is. */
  presentShowIds: ReadonlySet<string>;
  /** This database's podcast for each Apple Podcasts id the pool carries. */
  showsByItunes: ReadonlyMap<number, { id: string; slug: string }>;
  /** Pool person slugs that exist here as-is. */
  presentSpeakerSlugs: ReadonlySet<string>;
  /** This database's profile slug for each X handle (canonical @lowercase). */
  speakersByHandle: ReadonlyMap<string, { slug: string }>;
  /** The profile id behind each person slug the lookup found (by slug or by handle): a new pairing's nominee. */
  profileIds: ReadonlyMap<string, string>;
}

/** Pairings kept when the pool is re-pointed at a test database. Small on purpose: a test set, not a catalogue. */
export const TEST_POOL_SIZE = 10;
/** Of those, how many are real nominations (jackpots), so the jackpot path gets exercised too. */
export const TEST_POOL_JACKPOTS = 3;

/** The canonical `@lowercase` handle the pool keys people by. */
export const canonicalHandle = (handle: string) => toHandle(handle) ?? "";

/**
 * Is this the database the pool was built from? Judged by the shows, which every card needs: when at
 * least half of the pinned show ids exist here, it is. Half, not all, so a show deleted in production
 * cannot turn the live site into a ten-pairing test machine.
 */
export function isSourceDatabase(pool: SpinPool, presentShowIds: ReadonlySet<string>): boolean {
  const pinned = pool.shows.filter((s) => s.dlogosId);
  if (pinned.length === 0) return true;
  const present = pinned.filter((s) => presentShowIds.has(s.dlogosId as string)).length;
  return present * 2 >= pinned.length;
}

/**
 * Every person and show of the pool that exists in this database, re-pointed at this database's ids and slugs
 * (through the Apple Podcasts id and the X handle, the two keys shared across databases). Nothing is trimmed: a
 * page's own Spin draws its new pairings from all of them. Keyed by pool key.
 */
export function repointSides(pool: Pick<SpinPool, "speakers" | "shows">, lookup: PoolLookup): { speakers: Map<string, SpinSpeaker>; shows: Map<string, SpinShow> } {
  const shows = new Map<string, SpinShow>();
  for (const show of pool.shows) {
    if (show.dlogosId && lookup.presentShowIds.has(show.dlogosId)) {
      shows.set(show.key, show);
      continue;
    }
    const here = show.itunesId ? lookup.showsByItunes.get(show.itunesId) : undefined;
    if (here) shows.set(show.key, { ...show, dlogosId: here.id, dlogosSlug: here.slug });
  }

  const speakers = new Map<string, SpinSpeaker>();
  for (const speaker of pool.speakers) {
    if (speaker.dlogosSlug && lookup.presentSpeakerSlugs.has(speaker.dlogosSlug)) {
      speakers.set(speaker.key, speaker);
      continue;
    }
    const here = speaker.xHandle ? lookup.speakersByHandle.get(canonicalHandle(speaker.xHandle)) : undefined;
    if (here) speakers.set(speaker.key, { ...speaker, dlogosSlug: here.slug });
  }
  return { speakers, shows };
}

export function poolForDatabase(pool: SpinPool, lookup: PoolLookup): PoolForDatabase {
  if (isSourceDatabase(pool, lookup.presentShowIds)) return { ...pool, testPool: false };

  const { speakers, shows } = repointSides(pool, lookup);

  // Cards whose two sides both exist here, jackpots re-linked to this database's nomination page.
  const playable = pool.cards.flatMap((card) => {
    const speaker = speakers.get(card.speakerKey);
    const show = shows.get(card.showKey);
    if (!speaker || !show) return [];
    if (!card.existing) return [card];
    return [{ ...card, existing: { ...card.existing, href: `/podcasts/${show.dlogosSlug}/guests/${speaker.dlogosSlug}` } }];
  });

  const jackpots = playable.filter((c) => c.verdict === "jackpot").slice(0, TEST_POOL_JACKPOTS);
  const rest = playable.filter((c) => c.verdict !== "jackpot").slice(0, TEST_POOL_SIZE - jackpots.length);
  const kept = new Set([...jackpots, ...rest]);
  // Keep the pool's own order, so the set reads the same on every build.
  const cards = playable.filter((c) => kept.has(c));

  const speakerKeys = new Set(cards.map((c) => c.speakerKey));
  const showKeys = new Set(cards.map((c) => c.showKey));
  return {
    speakers: Array.from(speakers.values()).filter((s) => speakerKeys.has(s.key)),
    shows: Array.from(shows.values()).filter((s) => showKeys.has(s.key)),
    cards,
    testPool: true,
  };
}

/** Which of the pool's pinned show ids exist in this database. */
async function readPresentShowIds(db: Db, pool: Pick<SpinPool, "shows">): Promise<Set<string>> {
  const showIds = pool.shows.map((s) => s.dlogosId).filter((id): id is string => Boolean(id));
  if (showIds.length === 0) return new Set();
  const rows = await db.select({ id: podcasts.id }).from(podcasts).where(inArray(podcasts.id, showIds));
  return new Set(rows.map((r) => r.id));
}

/** The pool's keys a lookup reads by: pinned show ids, Apple Podcasts ids, person slugs, X handles. */
function poolKeys(pool: Pick<SpinPool, "speakers" | "shows">) {
  return {
    showIds: pool.shows.map((s) => s.dlogosId).filter((id): id is string => Boolean(id)),
    itunesIds: pool.shows.map((s) => s.itunesId).filter((id): id is number => typeof id === "number"),
    slugs: pool.speakers.map((s) => s.dlogosSlug).filter((slug): slug is string => Boolean(slug)),
    handles: pool.speakers.map((s) => s.xHandle).filter((h): h is string => Boolean(h)).map(canonicalHandle),
  };
}

/**
 * THE POOL LOOKUP (builder): what `repointSides` needs to know about this database, as bundle columns
 * (`pool_*`; a key list that is empty reads nothing). `presentShowIds` in hand leaves its part out.
 * Map with `toPoolLookup`.
 */
export function poolLookupColumns(db: Db, pool: Pick<SpinPool, "speakers" | "shows">, { withPresentShows = true }: { withPresentShows?: boolean } = {}): Record<string, SQL> {
  const { showIds, itunesIds, slugs, handles } = poolKeys(pool);
  return {
    ...(withPresentShows && showIds.length ? { pool_present: jsonRows(db.select(jsonFields({ id: podcasts.id })).from(podcasts).where(inArray(podcasts.id, showIds))) } : {}),
    ...(itunesIds.length
      ? { pool_itunes: jsonRows(db.select(jsonFields({ id: podcasts.id, slug: podcasts.slug, itunesId: podcasts.itunesId })).from(podcasts).where(inArray(podcasts.itunesId, itunesIds))) }
      : {}),
    ...(slugs.length ? { pool_slugs: jsonRows(db.select(jsonFields({ id: profiles.id, slug: profiles.slug })).from(profiles).where(inArray(profiles.slug, slugs))) } : {}),
    ...(handles.length
      ? { pool_handles: jsonRows(db.select(jsonFields({ id: profiles.id, slug: profiles.slug, xHandle: profiles.xHandle })).from(profiles).where(inArray(profiles.xHandle, handles))) }
      : {}),
  };
}

type LookupRow = { id: string; slug: string | null; itunesId?: number | null; xHandle?: string | null };

/** `poolLookupColumns`' answer as a `PoolLookup`; `presentShowIds` when the caller held it. */
export function toPoolLookup(raw: Record<string, unknown>, presentShowIds?: ReadonlySet<string>): PoolLookup {
  const rows = (key: string) => (raw[key] as LookupRow[] | undefined) ?? [];
  const showsByItunes = new Map<number, { id: string; slug: string }>();
  for (const row of rows("pool_itunes")) {
    const key = Number(row.itunesId);
    if (!showsByItunes.has(key)) showsByItunes.set(key, { id: row.id, slug: row.slug as string });
  }
  const speakersByHandle = new Map<string, { slug: string }>();
  const profileIds = new Map<string, string>();
  for (const row of rows("pool_slugs")) if (row.slug) profileIds.set(row.slug, row.id);
  for (const row of rows("pool_handles")) {
    if (row.xHandle && row.slug) speakersByHandle.set(row.xHandle, { slug: row.slug });
    if (row.slug) profileIds.set(row.slug, row.id);
  }
  return {
    presentShowIds: presentShowIds ?? new Set(rows("pool_present").map((r) => r.id)),
    showsByItunes,
    presentSpeakerSlugs: new Set(rows("pool_slugs").map((r) => r.slug).filter((slug): slug is string => Boolean(slug))),
    speakersByHandle,
    profileIds,
  };
}

/** Everything `repointSides` needs to know about this database: one statement (`poolLookupColumns`). */
export async function readPoolLookup(db: Db, pool: Pick<SpinPool, "speakers" | "shows">, presentShowIds?: Set<string>): Promise<PoolLookup> {
  const columns = poolLookupColumns(db, pool, { withPresentShows: !presentShowIds });
  const raw = Object.keys(columns).length ? ((await runBundle(db, columns)) as Record<string, unknown>) : {};
  return toPoolLookup(raw, presentShowIds);
}

/**
 * The pool for this database: as built on the database it was built from, else re-pointed and cut
 * to the test set. Throws on a failed read; the caller serves the pool as built (on production
 * that is exactly right, elsewhere votes that cannot find their pairing, never a broken page).
 */
export async function loadPoolForDatabase(db: Db, pool: SpinPool): Promise<PoolForDatabase> {
  const presentShowIds = await readPresentShowIds(db, pool);
  if (isSourceDatabase(pool, presentShowIds)) return { ...pool, testPool: false };
  return poolForDatabase(pool, await readPoolLookup(db, pool, presentShowIds));
}
