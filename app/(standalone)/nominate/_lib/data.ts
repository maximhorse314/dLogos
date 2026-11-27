import { cache } from "react";
import { cacheLife, unstable_cache } from "next/cache";
import { connection } from "next/server";
import { searchPodcasts, searchSpeakers } from "@/services/search";
import { getNominationCounts, listNominationShareCards } from "@/services/nominations";
import { getSignatureById, getViewerSignature, listPublicSupporters, type OwnSignature } from "@/services/votes";
import { callService } from "@/lib/services/callService";
import { listFavoriteSlugs } from "@/services/favorites";
import { rankedNominations, rankedPodcasts, rankedSpeakers } from "@/app/_shared/lib/discovery";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { timedQuery } from "@/app/_shared/lib/timing";
import { SearchProfilesSchema } from "@/schemas/profile";
import { listTeaserNominations, type RankedNomination, type RankedPodcast, type RankedSpeaker, type TeaserNomination } from "@/services/discovery";
import {
  CATEGORY_POOL_SIZE,
  RAIL_PAGE_SIZE,
  SPEAKER_CATEGORY_POOL_SIZE,
  dedupeByKey,
  matchesDomain,
  nominationCustomCards,
  podcastToShow,
  profileToSpeaker,
  recommendationsFromRows,
  showArt,
  showDomains,
  speakerDomains,
  type LiveRecommendation,
  type LiveShow,
  type LiveSpeaker,
  type NominationSearchRow,
  type PairStatus,
  type PodcastRow,
  type ProfileRow,
} from "@/lib/nominate/liveData";
import { isWebSpeaker, speakerFromWebPerson, type Fan } from "@/lib/nominate/logic";
import { loadCatalysts, loadShow, loadSpeaker } from "@/app/_shared/lib/pairEntities";
import type { NominationCustomCard } from "@/lib/nominate/shareCard";
import type { RailState, WebPick } from "./state";

/**
 * THE NOMINATE FLOW'S READS (docs/routes/nominate.md), one entry point per read: the Drizzle
 * services (`services/nominations`, `podcasts`, `profiles`, `discovery`). Search stays on
 * Elasticsearch. The pledge and boost reads are in `pledgeReads.ts`.
 *
 * Tiers (docs/playbooks/caching.md §2): a speaker or show by slug is `entity` (a miss held
 * seconds); the rails' rankings are `deploy`, like every other ranking a page without URL
 * params shows (the landing hero renders these same reads at deploy); search, catalysts,
 * share cards and recommendations are `content`; the pair's count and its supporters are
 * live; a fan's own signature and favourites are read only by Server Actions and the `?sig=`
 * the flow just wrote. A failed read degrades to its empty shape and is never cached.
 */

const MIN_QUERY = 2;
const LOG = { page: "nominate" };
const log = <T>(label: string, read: Promise<T>) => timedQuery(label, read, { page: "nominate" });

/** A read that degrades to `empty` (logged) instead of failing the step. */
async function degrade<T>(label: string, read: () => Promise<T>, empty: T): Promise<T> {
  try {
    return await log(label, read());
  } catch (error) {
    rethrowNextErrors(error);
    console.error(`[nominate] ${label} failed`, error);
    return empty;
  }
}

const firstWord = (name: string) => name.split(/\s+/)[0] ?? name;

/* ── Entities: a speaker or a show by slug (shared with the play sections' votes) ── */

export { loadCatalysts, loadShow, loadSpeaker };

/** A web-search pick, rebuilt from the URL. The vote re-validates it on the server. */
export function webSpeaker(pick: WebPick): LiveSpeaker {
  return speakerFromWebPerson({ person_key: pick.personKey, name: pick.name, image_url: pick.imageUrl }, pick.searchId);
}

/* ── The rails ───────────────────────────────────────────────────────── */

export interface RailPage<T> {
  items: T[];
  /** Is there a next page worth asking for. */
  hasMore: boolean;
}
type Rail<T> = RailPage<T> & { failed: boolean };

function rankedToSpeaker(r: RankedSpeaker): LiveSpeaker | null {
  const handle = r.xHandle || null;
  const key = r.slug || handle;
  if (!key || !r.name) return null;
  return {
    key,
    slug: r.slug,
    profileId: r.id,
    handle,
    name: r.name,
    shortName: firstWord(r.name),
    imageUrl: r.imageUrl ?? "",
    openCount: r.podcasts,
    totalVotes: r.votes,
    domains: speakerDomains(r.categories),
  };
}

function rankedToShow(r: RankedPodcast): LiveShow {
  return {
    key: r.slug,
    slug: r.slug,
    id: r.id,
    name: r.name,
    imageUrl: showArt(r.imageUrl),
    totals: { nominations: r.nominations, votes: r.votes },
    domains: showDomains(r.categories),
  };
}

/** Trending is the last 30 days (`TRENDING_PERIOD_DAYS`), most is all time. */
async function speakerRankingCached(tab: RailState["tab"], limit: number): Promise<LiveSpeaker[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure(
    "speaker ranking",
    async () => (await rankedSpeakers({ sort: tab === "most" ? "votes" : "month", limit })).map(rankedToSpeaker).filter((s): s is LiveSpeaker => s !== null),
    { ...LOG, tab },
  );
}

async function showRankingCached(tab: RailState["tab"], limit: number): Promise<LiveShow[] | null> {
  "use cache";
  cacheLife("deploy");
  return nullOnFailure(
    "show ranking",
    async () => (await rankedPodcasts(tab === "most" ? { sort: "votes", limit } : { sort: "window", windowDays: 30, limit })).map(rankedToShow),
    { ...LOG, tab },
  );
}

/** Speaker search (a leading "@" searches handles), never creating a profile. */
async function speakerSearchCached(query: string, limit: number): Promise<LiveSpeaker[] | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "speaker search",
    async () => {
      const parsed = SearchProfilesSchema.safeParse({
        ...(query.startsWith("@") ? { x_handle: query.replace(/\s/g, "") } : { name: query }),
        skipAutoCreate: "true",
        limit: String(Math.min(limit, 50)),
        page: "1",
      });
      if (!parsed.success) return [];
      const { name, x_handle, is_kol, limit: size } = parsed.data;
      const { data } = await callService(searchSpeakers, { name, xHandle: x_handle, isKol: is_kol, limit: size });
      const rows = data.profiles as unknown as ProfileRow[];
      return rows.map(profileToSpeaker).filter((s): s is LiveSpeaker => s !== null);
    },
    LOG,
  );
}

async function showSearchCached(query: string, limit: number): Promise<LiveShow[] | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "show search",
    async () => {
      const { data } = await callService(searchPodcasts, { query, limit: Math.min(limit, 50) });
      return (data.podcasts as unknown as PodcastRow[]).map(podcastToShow).filter((s): s is LiveShow => s !== null);
    },
    LOG,
  );
}

/** The first `pages` pages as one read (`pages × RAIL_PAGE_SIZE`); more exist when it came back full. */
function paged<T extends { key: string }>(rows: T[] | null, limit: number): Rail<T> {
  if (!rows) return { items: [], hasMore: false, failed: true };
  return { items: dedupeByKey(rows), hasMore: rows.length >= limit, failed: false };
}

/**
 * The Favorites tab's order: account favourites first in the rank list, this session's picks
 * after them (last wins), each key once, then newest rank first.
 */
function favoritesOrder(account: string[], session: string[]): string[] {
  return [...account.filter((key) => !session.includes(key)), ...session].reverse();
}

export async function loadSpeakerRail(rail: RailState, accountFavorites: string[] = []): Promise<Rail<LiveSpeaker>> {
  const query = rail.query.trim();
  if (rail.tab === "favorites" && query.length < MIN_QUERY) {
    const picked = await Promise.all(favoritesOrder(accountFavorites, rail.favorites).map((slug) => loadSpeaker(slug)));
    return { items: picked.filter((s): s is LiveSpeaker => s !== null), hasMore: false, failed: false };
  }
  const limit = rail.pages * RAIL_PAGE_SIZE;
  if (query.length >= MIN_QUERY) return paged(await log("speaker search", speakerSearchCached(query, limit)), limit);
  if (rail.category) {
    // One pooled read, filtered before truncating.
    const pool = await log("speakers", speakerRankingCached(rail.tab, SPEAKER_CATEGORY_POOL_SIZE));
    if (!pool) return { items: [], hasMore: false, failed: true };
    return { items: pool.filter((s) => matchesDomain(s, rail.category)).slice(0, RAIL_PAGE_SIZE), hasMore: false, failed: false };
  }
  return paged(await log("speakers", speakerRankingCached(rail.tab, limit)), limit);
}

export async function loadShowRail(rail: RailState, accountFavorites: string[] = []): Promise<Rail<LiveShow>> {
  const query = rail.query.trim();
  if (rail.tab === "favorites" && query.length < MIN_QUERY) {
    const picked = await Promise.all(favoritesOrder(accountFavorites, rail.favorites).map((slug) => loadShow(slug)));
    return { items: picked.filter((s): s is LiveShow => s !== null && matchesDomain(s, rail.category)), hasMore: false, failed: false };
  }
  const limit = rail.pages * RAIL_PAGE_SIZE;
  if (query.length >= MIN_QUERY) {
    const rows = await log("show search", showSearchCached(query, limit));
    return paged(rows?.filter((s) => matchesDomain(s, rail.category)) ?? null, rows ? limit : 0);
  }
  if (rail.category) {
    const pool = await log("shows", showRankingCached(rail.tab, CATEGORY_POOL_SIZE));
    if (!pool) return { items: [], hasMore: false, failed: true };
    return { items: pool.filter((s) => matchesDomain(s, rail.category)).slice(0, RAIL_PAGE_SIZE), hasMore: false, failed: false };
  }
  return paged(await log("shows", showRankingCached(rail.tab, limit)), limit);
}

/* ── Live: the pair's count and its supporters ───────────────────────── */

const pairHref = (show: LiveShow, speaker: LiveSpeaker) => `/podcasts/${show.slug}/guests/${speaker.slug ?? speaker.handle ?? ""}`;

/**
 * The pair's status, read per request (a vote count is live). Null is "not checked" (a failed
 * read), which the payoff renders as its own sentence; a web pick is answered locally, since no
 * nomination can exist for someone not in the database.
 */
export async function loadPairStatus(speaker: LiveSpeaker, show: LiveShow): Promise<PairStatus | null> {
  if (isWebSpeaker(speaker)) return { exists: false, votes: 0, href: null };
  if (!show.id || !speaker.profileId) return null;
  await connection();
  const subject = { podcastId: show.id, nomineeProfileId: speaker.profileId };
  const votes = await degrade(
    "pair",
    () => callService(getNominationCounts, subject).then((r) => r.data.signatureCount),
    null as number | null,
  );
  if (votes === null) return null;
  return { exists: votes > 0, votes, href: votes > 0 ? pairHref(show, speaker) : null };
}

function initialsOfFan(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => Array.from(p)[0] ?? "")
      .join("")
      .toUpperCase() || "?"
  );
}

/** The faces behind a real nomination's count: public signatures, newest first, photos first. Live. */
export async function loadFans(show: LiveShow, speaker: LiveSpeaker): Promise<{ fans: Fan[]; total: number }> {
  if (!show.id || !speaker.profileId) return { fans: [], total: 0 };
  await connection();
  const pair = { podcastId: show.id, nomineeProfileId: speaker.profileId };
  const data = await degrade(
    "fans",
    async () => (await callService(listPublicSupporters, { pair, limit: 24 })).data,
    { supporters: [], total: 0 },
  );
  return {
    fans: data.supporters.map((r) => ({ id: r.id, name: r.name, imageUrl: r.imageUrl, initials: initialsOfFan(r.name) })),
    total: data.total,
  };
}

/* ── Content: catalysts, share cards, recommendations ────────────────── */

async function customCardsCached(podcastId: string, nomineeProfileId: string): Promise<NominationCustomCard[] | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "custom cards",
    async () => {
      const { data: cards } = await callService(listNominationShareCards, { podcastId, nomineeProfileId });
      return nominationCustomCards(cards.map((c) => ({ slot: c.slot, image_url: c.imageUrl, hero_order: c.heroOrder })));
    },
    LOG,
  );
}

export async function loadCustomCards(speaker: LiveSpeaker, show: LiveShow): Promise<NominationCustomCard[]> {
  if (!show.id || isWebSpeaker(speaker) || !(speaker.slug || speaker.handle) || !speaker.profileId) return [];
  return (await log("custom cards", customCardsCached(show.id, speaker.profileId))) ?? [];
}

function toSearchRow(n: RankedNomination): NominationSearchRow | null {
  if (!n.nominee.slug || !n.podcast.slug) return null;
  return {
    id: `${n.podcast.id}:${n.nominee.id}`,
    href: `/podcasts/${n.podcast.slug}/guests/${n.nominee.slug}`,
    podcast_id: n.podcast.id,
    podcast_name: n.podcast.name,
    podcast_slug: n.podcast.slug,
    podcast_image_url: n.podcast.imageUrl,
    x_handle: n.nominee.xHandle || null,
    speaker_slug: n.nominee.slug,
    speaker_name: n.nominee.name,
    speaker_image_url: n.nominee.imageUrl,
    signatures_count: n.votes,
  };
}

/** Open nominations next to this pair: the same speaker on other shows first, then the same show. */
async function recommendationsCached(podcastId: string, nomineeProfileId: string | null): Promise<NominationSearchRow[] | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "recommendations",
    async () => {
      const [bySpeaker, byShow] = await Promise.all([
        nomineeProfileId ? rankedNominations({ nomineeProfileId, limit: 8 }) : [],
        rankedNominations({ podcastId, limit: 8 }),
      ]);
      return [...bySpeaker, ...byShow].map(toSearchRow).filter((r): r is NominationSearchRow => r !== null);
    },
    LOG,
  );
}

export async function loadRecommendations(speaker: LiveSpeaker, show: LiveShow): Promise<LiveRecommendation[] | null> {
  if (!show.id || isWebSpeaker(speaker)) return [];
  const rows = await log("recommendations", recommendationsCached(show.id, speaker.profileId ?? null));
  return rows ? recommendationsFromRows(rows, speaker, show) : null;
}

/* ── The fan's own signature and favourites ──────────────────────────── */

/** The signature this flow just wrote (`?sig=`), scoped to the pair: its `?ref=`, Voter #N and words. */
export async function loadSignatureById(sigId: string, show: LiveShow, speaker: LiveSpeaker): Promise<OwnSignature | null> {
  if (!show.id || !speaker.profileId || !/^[0-9a-f-]{36}$/i.test(sigId)) return null;
  await connection();
  const pair = { podcastId: show.id, nomineeProfileId: speaker.profileId };
  return degrade(
    "signature",
    async () => (await callService(getSignatureById, { pair, signatureId: sigId })).data,
    null,
  );
}

/** A signed-in fan's own signature on the pair (their profile, or the address they voted with). Server Actions only. */
export async function loadViewerSignature(show: LiveShow, speaker: LiveSpeaker, viewer: { profileId: string; email: string }): Promise<OwnSignature | null> {
  if (!show.id || !speaker.profileId) return null;
  const pair = { podcastId: show.id, nomineeProfileId: speaker.profileId };
  return degrade(
    "viewer signature",
    async () => (await callService(getViewerSignature, { pair, viewer: { profileId: viewer.profileId, email: viewer.email } })).data,
    null,
  );
}

/** The fan's own signature: the one this flow just wrote, else the signed-in viewer's. */
export async function loadOwnSignature(
  sigId: string | null,
  show: LiveShow,
  speaker: LiveSpeaker,
  viewer: { profileId: string; email: string } | null,
): Promise<OwnSignature | null> {
  const written = sigId ? await loadSignatureById(sigId, show, speaker) : null;
  return written ?? (viewer ? loadViewerSignature(show, speaker, viewer) : null);
}

/** How many account favourites seed a Favorites tab. */
const ACCOUNT_FAVORITES_LIMIT = 10;

export interface AccountFavorites {
  /** Profile slugs, newest favourite first. */
  speakers: string[];
  /** Podcast slugs, newest favourite first. */
  shows: string[];
}

/** A signed-in fan's favourite speakers and shows, for the Favorites tab. Server Actions only. */
export async function loadAccountFavorites(profileId: string): Promise<AccountFavorites> {
  return degrade(
    "favorites",
    async () => (await callService(listFavoriteSlugs, { profileId, limit: ACCOUNT_FAVORITES_LIMIT })).data,
    { speakers: [], shows: [] },
  );
}

/* ── The socket teaser ────────────────────────────────────────────────── */

/*
 * The real nominations the empty sockets rotate through (`services/discovery` `listTeaserNominations`), site-wide,
 * kept for the route's own `s-maxage=600`. Its own data-cache entry: the landing hero's
 * deploy-tier default reads it too, and a nested `use cache` lifetime would shorten that page's.
 */
const loadTeaserCached = unstable_cache(async () => (await callService(listTeaserNominations, undefined)).data, ["landing-teaser"], { revalidate: 600 });

export const loadTeaser = cache((): Promise<TeaserNomination[]> => degrade("teaser", () => loadTeaserCached(), []));
