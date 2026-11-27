// FROZEN ORACLE (2026-10-21): a page's Spin scope and Swipe deck as read before `services/spin/play.ts`
// (services/spin/scope.ts and swipe.ts, and pool.ts's lookup, at c5fd003dc). See play.pglite.ts.
/**
 * A page's own Spin, read on the server: the page's side, its real nominations as cards, Spin's
 * researched pairings for it, and the pool's nearest candidates for new pairings. Reads only.
 *
 * Images ship as SOURCE URLs, like the rest of Spin: the reels proxy them, and the vote target and share cards
 * proxy them themselves (proxying twice 404s, g67).
 */

import { eq, inArray } from "drizzle-orm";
import { podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { normalizeCategorySlugs } from "@/constants/categories";
import { bareHandle, personName } from "@/services/profiles/identity";
import { listNominationsForPodcast, listNominationsForSpeaker, type RankedNomination } from "@/services/discovery";
import { renderableImage } from "@/lib/images/renderable";
import { largestAvatar } from "@/lib/swipe/swipeLogic";
import { lanesForCategories, type SpinLane } from "@/lib/spin/research/lanes";
import { spinCards, spinShows, spinSpeakers } from "@/lib/spin/data";
import { REAL_LANDINGS, realCard, type SpinScopeData } from "@/lib/spin/scopeLogic";
import type { SpinCard, SpinShow, SpinSpeaker } from "@/lib/spin/types";
import { canonicalHandle, repointSides, type PoolLookup, type SpinPool } from "@/services/spin/pool";

/** Enough of a page's nominations that a candidate already nominated there is never offered as new. */
const REAL_READ = 150;
const WEEK_READ = 80;
/** How many new pairings the machine can offer once the real and researched ones are seen. */
const CANDIDATES = 24;

/** The pool as it exists in this database, re-read at most every ten minutes per server instance. */
const LOOKUP_TTL_MS = 10 * 60 * 1000;
let sidesCache: { at: number; sides: ReturnType<typeof repointSides> } | null = null;

async function poolSidesHere(db: Db): Promise<ReturnType<typeof repointSides>> {
  if (sidesCache && Date.now() - sidesCache.at < LOOKUP_TTL_MS) return sidesCache.sides;
  const pool = { speakers: spinSpeakers, shows: spinShows };
  const lookup = await readPoolLookup(db, pool);
  const sides = repointSides(pool, lookup);
  sidesCache = { at: Date.now(), sides };
  return sides;
}

const sourceAvatar = (url: string | null | undefined): string => largestAvatar(url ?? null) ?? "";

function weekCounts(week: RankedNomination[]): Map<string, number> {
  return new Map(week.filter((w) => w.nominee.slug).map((w) => [`${w.podcast.id}:${w.nominee.slug}`, w.votes]));
}

/** Lane overlap first, then the pool's own order: nearest first. */
function nearest<T extends { key: string; lanes?: SpinLane[] }>(items: T[], lanes: ReadonlySet<SpinLane>, limit: number): string[] {
  return items
    .map((item, i) => ({ key: item.key, overlap: (item.lanes ?? []).filter((l) => lanes.has(l)).length, i }))
    .sort((a, b) => b.overlap - a.overlap || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.key);
}

/**
 * The researched card for a pairing, carrying the live count when the pairing is a real nomination here, or no
 * count at all when it is not (the committed pool's counts are production's, and can be stale or foreign).
 */
function withLiveCount(card: SpinCard, live: { votes: number; href: string } | null): SpinCard {
  return { ...card, existing: live };
}

async function scopeForPodcast(db: Db, podcastId: string): Promise<SpinScopeData | null> {
  const [[podcast], top, week, sides] = await Promise.all([
    db
      .select({ id: podcasts.id, slug: podcasts.slug, name: podcasts.name, host: podcasts.host, image_url: podcasts.imageUrl, itunes_id: podcasts.itunesId, categories: podcasts.categories })
      .from(podcasts)
      .where(eq(podcasts.id, podcastId))
      .limit(1),
    listNominationsForPodcast(db, { podcastId, limit: REAL_READ }),
    listNominationsForPodcast(db, { podcastId, windowDays: 7, limit: WEEK_READ }),
    poolSidesHere(db),
  ]);
  if (!podcast?.slug) return null;

  const poolShow = Array.from(sides.shows.values()).find((sh) => sh.dlogosId === podcast.id) ?? null;
  const pinned: SpinShow = {
    key: poolShow?.key ?? `p-${podcast.id}`,
    name: podcast.name,
    host: podcast.host ?? poolShow?.host ?? "",
    imageUrl: podcast.image_url ?? poolShow?.imageUrl ?? "",
    dlogosId: podcast.id,
    dlogosSlug: podcast.slug,
    itunesId: podcast.itunes_id === null ? null : Number(podcast.itunes_id),
    lanes: poolShow?.lanes?.length ? poolShow.lanes : lanesForCategories(podcast.categories ?? []),
    categories: normalizeCategorySlugs(podcast.categories ?? []),
  };

  const poolSpeakers = Array.from(sides.speakers.values());
  const poolBySlug = new Map(poolSpeakers.filter((sp) => sp.dlogosSlug).map((sp) => [sp.dlogosSlug as string, sp]));
  const poolByHandle = new Map(poolSpeakers.filter((sp) => sp.xHandle).map((sp) => [bareHandle(sp.xHandle), sp]));
  const authoredFor = new Map(spinCards.filter((c) => c.showKey === pinned.key).map((c) => [c.speakerKey, c]));
  const weekBy = weekCounts(week);

  const speakers = new Map<string, SpinSpeaker>();
  const cards: SpinCard[] = [];
  const realKeys = new Set<string>();
  const rows = top.filter((r) => r.nominee.slug);
  rows.forEach((row, i) => {
    const slug = row.nominee.slug as string;
    const inPool = poolBySlug.get(slug) ?? (row.nominee.xHandle ? poolByHandle.get(row.nominee.xHandle) : undefined);
    // The page's own photo first (what the podium and leaderboard show), the pool's researched one only as a fallback.
    const photo = sourceAvatar(row.nominee.imageUrl);
    const speaker: SpinSpeaker = inPool
      ? { ...inPool, dlogosSlug: slug, imageUrl: photo || inPool.imageUrl }
      : {
          key: `n-${slug}`,
          name: row.nominee.name,
          tagline: "",
          imageUrl: photo,
          dlogosSlug: slug,
          xHandle: row.nominee.xHandle || null,
          lanes: [],
          categories: [],
        };
    realKeys.add(speaker.key);
    if (i >= REAL_LANDINGS) return;
    speakers.set(speaker.key, speaker);
    const live = { votes: row.votes, href: `/podcasts/${podcast.slug}/guests/${slug}` };
    const authored = authoredFor.get(speaker.key);
    cards.push(
      authored
        ? withLiveCount(authored, live)
        : realCard({ speakerKey: speaker.key, showKey: pinned.key, votes: row.votes, votes7d: weekBy.get(`${podcast.id}:${slug}`) ?? 0, href: live.href, rank: i + 1, lock: "show" })
    );
  });

  // Researched pairings for this show whose person is not a real nomination here yet.
  for (const [speakerKey, card] of Array.from(authoredFor.entries())) {
    if (realKeys.has(speakerKey)) continue;
    const speaker = sides.speakers.get(speakerKey);
    if (!speaker) continue;
    speakers.set(speaker.key, speaker);
    cards.push(withLiveCount(card, null));
    realKeys.add(speaker.key);
  }

  const lanes = new Set(pinned.lanes ?? []);
  const candidates = nearest(poolSpeakers.filter((sp) => !realKeys.has(sp.key)), lanes, CANDIDATES);
  candidates.forEach((key) => {
    const sp = sides.speakers.get(key);
    if (sp) speakers.set(sp.key, sp);
  });

  return {
    lock: "show",
    pinnedKey: pinned.key,
    speakers: Array.from(speakers.values()),
    shows: [pinned],
    cards,
    candidates,
    asOf: new Date().toISOString(),
  };
}

async function scopeForSpeaker(db: Db, profileId: string): Promise<SpinScopeData | null> {
  const [[profile], top, week, sides] = await Promise.all([
    db
      .select({
        id: profiles.id,
        slug: profiles.slug,
        first_name: profiles.firstName,
        last_name: profiles.lastName,
        username: profiles.username,
        image_url: profiles.imageUrl,
        x_handle: profiles.xHandle,
        categories: profiles.categories,
      })
      .from(profiles)
      .where(eq(profiles.id, profileId))
      .limit(1),
    listNominationsForSpeaker(db, { nomineeProfileId: profileId, limit: REAL_READ }),
    listNominationsForSpeaker(db, { nomineeProfileId: profileId, windowDays: 7, limit: WEEK_READ }),
    poolSidesHere(db),
  ]);
  if (!profile?.slug) return null;

  const poolSpeakers = Array.from(sides.speakers.values());
  const inPool =
    poolSpeakers.find((sp) => sp.dlogosSlug === profile.slug) ??
    (profile.x_handle ? poolSpeakers.find((sp) => sp.xHandle && canonicalHandle(sp.xHandle) === canonicalHandle(profile.x_handle as string)) : undefined);
  const name = personName(profile.first_name, profile.last_name) || profile.username || inPool?.name || "";
  const pinned: SpinSpeaker = {
    key: inPool?.key ?? `n-${profile.slug}`,
    name,
    tagline: inPool?.tagline ?? "",
    imageUrl: sourceAvatar(renderableImage(profile.image_url, "person")) || inPool?.imageUrl || "",
    dlogosSlug: profile.slug,
    xHandle: bareHandle(profile.x_handle) || null,
    lanes: inPool?.lanes?.length ? inPool.lanes : lanesForCategories(profile.categories ?? []),
    categories: normalizeCategorySlugs(profile.categories ?? []),
  };
  const firstName = profile.first_name?.trim() || name.split(/\s+/)[0] || "";

  const poolShows = Array.from(sides.shows.values());
  const poolShowById = new Map(poolShows.filter((sh) => sh.dlogosId).map((sh) => [sh.dlogosId as string, sh]));
  const authoredFor = new Map(spinCards.filter((c) => c.speakerKey === pinned.key).map((c) => [c.showKey, c]));
  const weekBy = weekCounts(week);

  const shows = new Map<string, SpinShow>();
  const cards: SpinCard[] = [];
  const realKeys = new Set<string>();
  const lanes = new Set(pinned.lanes ?? []);
  top.forEach((row, i) => {
    const inPoolShow = poolShowById.get(row.podcast.id);
    const show: SpinShow = inPoolShow
      ? { ...inPoolShow, dlogosSlug: row.podcast.slug, imageUrl: row.podcast.imageUrl || inPoolShow.imageUrl }
      : {
          key: `p-${row.podcast.id}`,
          name: row.podcast.name,
          host: "",
          imageUrl: row.podcast.imageUrl ?? "",
          dlogosId: row.podcast.id,
          dlogosSlug: row.podcast.slug,
          lanes: [],
          categories: [],
        };
    realKeys.add(show.key);
    // The shows fans already want them on say where their lanes are, whatever the profile carries.
    (show.lanes ?? []).forEach((l) => lanes.add(l));
    if (i >= REAL_LANDINGS) return;
    shows.set(show.key, show);
    const href = `/podcasts/${row.podcast.slug}/guests/${profile.slug}`;
    const authored = authoredFor.get(show.key);
    cards.push(
      authored
        ? withLiveCount(authored, { votes: row.votes, href })
        : realCard({
            speakerKey: pinned.key,
            showKey: show.key,
            votes: row.votes,
            votes7d: weekBy.get(`${row.podcast.id}:${profile.slug}`) ?? 0,
            href,
            rank: i + 1,
            lock: "speaker",
            firstName,
          })
    );
  });

  for (const [showKey, card] of Array.from(authoredFor.entries())) {
    if (realKeys.has(showKey)) continue;
    const show = sides.shows.get(showKey);
    if (!show) continue;
    shows.set(show.key, show);
    cards.push(withLiveCount(card, null));
    realKeys.add(show.key);
  }

  const candidates = nearest(poolShows.filter((sh) => !realKeys.has(sh.key)), lanes, CANDIDATES);
  candidates.forEach((key) => {
    const sh = sides.shows.get(key);
    if (sh) shows.set(sh.key, sh);
  });

  return {
    lock: "speaker",
    pinnedKey: pinned.key,
    speakers: [pinned],
    shows: Array.from(shows.values()),
    cards,
    candidates,
    asOf: new Date().toISOString(),
  };
}

/**
 * A page's own Spin: one show's (`podcastId`, the show held) or one person's (`profileId`, the
 * person held). Null when the subject has no page.
 */
export async function loadSpinScope(db: Db, subject: { podcastId: string } | { profileId: string }): Promise<SpinScopeData | null> {
  return "podcastId" in subject ? scopeForPodcast(db, subject.podcastId) : scopeForSpeaker(db, subject.profileId);
}

/** Which of the pool's pinned show ids exist in this database. */
async function readPresentShowIds(db: Db, pool: Pick<SpinPool, "shows">): Promise<Set<string>> {
  const showIds = pool.shows.map((s) => s.dlogosId).filter((id): id is string => Boolean(id));
  if (showIds.length === 0) return new Set();
  const rows = await db.select({ id: podcasts.id }).from(podcasts).where(inArray(podcasts.id, showIds));
  return new Set(rows.map((r) => r.id));
}

/** Everything `repointSides` needs to know about this database, in a few batched reads. */
export async function readPoolLookup(db: Db, pool: Pick<SpinPool, "speakers" | "shows">, presentShowIds?: Set<string>): Promise<PoolLookup> {
  const itunesIds = pool.shows.map((s) => s.itunesId).filter((id): id is number => typeof id === "number");
  const slugs = pool.speakers.map((s) => s.dlogosSlug).filter((slug): slug is string => Boolean(slug));
  const handles = pool.speakers.map((s) => s.xHandle).filter((h): h is string => Boolean(h)).map(canonicalHandle);
  const [present, byItunes, bySlug, byHandle] = await Promise.all([
    presentShowIds ? Promise.resolve(presentShowIds) : readPresentShowIds(db, pool),
    itunesIds.length ? db.select({ id: podcasts.id, slug: podcasts.slug, itunesId: podcasts.itunesId }).from(podcasts).where(inArray(podcasts.itunesId, itunesIds)) : Promise.resolve([]),
    slugs.length ? db.select({ slug: profiles.slug }).from(profiles).where(inArray(profiles.slug, slugs)) : Promise.resolve([]),
    handles.length ? db.select({ slug: profiles.slug, xHandle: profiles.xHandle }).from(profiles).where(inArray(profiles.xHandle, handles)) : Promise.resolve([]),
  ]);
  const showsByItunes = new Map<number, { id: string; slug: string }>();
  for (const row of byItunes) {
    const key = Number(row.itunesId);
    if (!showsByItunes.has(key)) showsByItunes.set(key, { id: row.id, slug: row.slug });
  }
  const speakersByHandle = new Map<string, { slug: string }>();
  for (const row of byHandle) if (row.xHandle && row.slug) speakersByHandle.set(row.xHandle, { slug: row.slug });
  return {
    presentShowIds: present,
    showsByItunes,
    presentSpeakerSlugs: new Set(bySlug.map((r) => r.slug).filter((slug): slug is string => Boolean(slug))),
    speakersByHandle,
    profileIds: new Map(), // the lookup's later field; repointSides never reads it
  };
}
