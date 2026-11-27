/**
 * A page's own Spin, read on the server: the page's side, its real nominations as cards, Spin's
 * researched pairings for it, and the pool's nearest candidates for new pairings. Reads only.
 *
 * Images ship as SOURCE URLs, like the rest of Spin: the reels proxy them, and the vote target and share cards
 * proxy them themselves (proxying twice 404s, g67).
 */

import { normalizeCategorySlugs } from "@/constants/categories";
import { bareHandle, personName } from "@/services/profiles/identity";
import type { RankedNomination } from "@/services/discovery";
import { renderableImage } from "@/lib/images/renderable";
import { largestAvatar } from "@/lib/swipe/swipeLogic";
import { lanesForCategories, type SpinLane } from "@/lib/spin/research/lanes";
import { spinCards, spinShows, spinSpeakers } from "@/lib/spin/data";
import { REAL_LANDINGS, realCard, type SpinScopeData } from "@/lib/spin/scopeLogic";
import type { SpinCard, SpinShow, SpinSpeaker } from "@/lib/spin/types";
import { canonicalHandle, type repointSides } from "./pool";

/** Enough of a page's nominations that a candidate already nominated there is never offered as new. */
export const REAL_READ = 150;
/** The page's last-7-days ranking, for each card's weekly count. */
export const WEEK_READ = 80;
/** How many new pairings the machine can offer once the real and researched ones are seen. */
const CANDIDATES = 24;

/** The pool's people and shows as they exist in this database (`repointSides`). */
export type PoolSides = ReturnType<typeof repointSides>;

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

/** The show's row a podcast page's Spin pins (`spinPodcastQuery`). */
export interface SpinPodcastRow {
  id: string;
  slug: string;
  name: string;
  host: string | null;
  image_url: string | null;
  itunes_id: number | null;
  categories: string[] | null;
}

/** The person's row a speaker page's Spin pins (`spinProfileQuery`). */
export interface SpinProfileRow {
  id: string;
  slug: string | null;
  first_name: string | null;
  last_name: string | null;
  username: string | null;
  image_url: string | null;
  x_handle: string | null;
  categories: string[] | null;
}

/**
 * A show's own Spin from its reads (`services/spin/play.ts`): the show's row, its nominations by votes
 * (`REAL_READ`) and over the last week (`WEEK_READ`), and the pool here. Null when the show has no page.
 */
export function spinScopeOfPodcast(podcast: SpinPodcastRow | null | undefined, top: RankedNomination[], week: RankedNomination[], sides: PoolSides): SpinScopeData | null {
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

/** A person's own Spin from its reads, as `spinScopeOfPodcast`. Null when the person has no page. */
export function spinScopeOfSpeaker(profile: SpinProfileRow | null | undefined, top: RankedNomination[], week: RankedNomination[], sides: PoolSides): SpinScopeData | null {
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
