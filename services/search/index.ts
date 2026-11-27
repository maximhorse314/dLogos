import { and, desc, eq, inArray, or, sql } from "drizzle-orm";
import { nameIs } from "@/services/profiles/names";
import { podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { Podcast } from "@/interfaces/podcast";
import type { Profile, UserIdentity } from "@/interfaces/petition";
import type { PersonRow } from "@/services/profiles";
import { renderableImage, imageUrlOr } from "@/lib/images/renderable";
import { logEvent } from "@/lib/errors";
import { personName, toHandle } from "@/services/profiles/identity";
import { listNominationsForPodcast, listNominationsForSpeaker, type RankedNomination } from "@/services/discovery";
import { getSearchClient } from "./client";
import {
  indexPodcast as indexPodcastDocument,
  indexSpeaker as indexSpeakerDocument,
  isElasticsearchAvailable,
  searchPodcasts as searchPodcastsInEs,
  searchSpeakers as searchSpeakersInEs,
} from "./elasticsearch";

/**
 * SEARCH: podcasts, speakers and nominations, Elasticsearch first with a Postgres fallback, plus
 * the index writes (effects of podcast and profile writes). The four GET typeaheads, the browse
 * pages' search action and the nominate flow call these; nothing calls Elasticsearch directly.
 */

export { getSearchClient } from "./client";

/** Which backend answered; the routes cache only an Elasticsearch answer. */
export type SearchSource = "elasticsearch" | "database";

/** A podcast hit: the basic columns plus a relevance score (0 for the database fallback). */
export type PodcastHit = Pick<Podcast, "id" | "name" | "slug" | "description" | "categories" | "image_url" | "total_episodes_count" | "pi_popularity_score"> & {
  relevance_score: number;
};

export interface PodcastSearch {
  podcasts: PodcastHit[];
  total: number;
  source: SearchSource;
}

/**
 * The database fallback (no search engine, or its failure or empty answer) matches the exact name,
 * which an index serves (`idx_podcasts_name_lower`, `idx_profiles_name_lower`), never `%query%`: that
 * read the whole table (2.8M podcasts) on every failed or empty search until the 2026-10-29 incident
 * (docs/playbooks/services.md §9 rule 5).
 */
async function podcastsByName(db: Db, query: string, limit: number): Promise<PodcastHit[]> {
  const rows = await db
    .select({
      id: podcasts.id,
      name: podcasts.name,
      slug: podcasts.slug,
      description: podcasts.description,
      categories: podcasts.categories,
      image_url: podcasts.imageUrl,
      total_episodes_count: podcasts.totalEpisodesCount,
      pi_popularity_score: podcasts.piPopularityScore,
    })
    .from(podcasts)
    .where(sql`lower(${podcasts.name}) = lower(${query.trim()})`)
    .orderBy(desc(podcasts.createdAt))
    .limit(limit);
  return rows.map((p) => ({
    ...p,
    description: p.description ?? undefined,
    categories: p.categories ?? undefined,
    image_url: imageUrlOr(p.image_url),
    total_episodes_count: p.total_episodes_count ?? undefined,
    pi_popularity_score: p.pi_popularity_score ?? undefined,
    relevance_score: 0,
  })) as PodcastHit[];
}

/**
 * Podcasts matching a query (`page` from 1). Elasticsearch, reranked by dLogos activity; the
 * database's exact name match (`podcastsByName`) when Elasticsearch is not configured, fails, or finds nothing
 * (a podcast created a moment ago is not indexed yet).
 */
export async function searchPodcasts(db: Db, { query, category, page = 1, limit }: { query: string; category?: string; page?: number; limit: number }): Promise<PodcastSearch> {
  const es = await getSearchClient();
  if (isElasticsearchAvailable(es)) {
    try {
      const found = await searchPodcastsInEs(es, db, query, {
        page: page - 1,
        size: limit,
        sort: "popularity",
        filters: { categories: category ? [category] : undefined },
        highlight: false,
        suggest: false,
      });
      if (found.podcasts.length > 0 || query.trim().length < 2) {
        return { podcasts: found.podcasts.map((p) => ({ ...p, image_url: imageUrlOr(p.image_url) })) as PodcastHit[], total: found.total, source: "elasticsearch" };
      }
    } catch (error) {
      logEvent("warn", "[search] podcast search fell back to the database", { error: String(error) });
    }
  }
  const rows = await podcastsByName(db, query, limit);
  return { podcasts: rows, total: rows.length, source: "database" };
}

export interface SpeakerSearch {
  profiles: Profile[];
  source: SearchSource | null;
}

const withRenderableImage = (p: Profile): Profile => ({ ...p, image_url: renderableImage(p.image_url, "person") ?? undefined });

/**
 * Speakers (scraped public figures and registered KOLs) by name or handle (`page` from 1):
 * Elasticsearch first, then the database, most followers first: the exact name ("first rest", `nameIs`)
 * or handle. `source` is null when neither found anyone.
 */
export async function searchSpeakers(
  db: Db,
  { name, xHandle, isKol, page = 1, limit }: { name?: string; xHandle?: string | null; isKol?: boolean; page?: number; limit: number },
): Promise<SpeakerSearch> {
  const query = name || xHandle || "";
  if (!query) return { profiles: [], source: null };
  const es = await getSearchClient();
  if (isElasticsearchAvailable(es)) {
    try {
      const found = await searchSpeakersInEs(es, query, { page: page - 1, size: limit, is_kol: isKol, highlight: false, suggest: false });
      if (found.speakers.length > 0) return { profiles: (found.speakers as unknown as Profile[]).map(withRenderableImage), source: "elasticsearch" };
    } catch (error) {
      logEvent("warn", "[search] speaker search fell back to the database", { error: String(error) });
    }
  }
  const bare = query.trim().replace(/^@/, "");
  const [first, ...rest] = bare.split(/\s+/);
  // A handle as stored, with or without its "@", as typed or lowercase: all served by idx_profiles_x_handle.
  const handles = Array.from(new Set([bare, bare.toLowerCase()].flatMap((h) => [h, `@${h}`])));
  const rows = await db
    .select({
      id: profiles.id,
      first_name: profiles.firstName,
      last_name: profiles.lastName,
      x_handle: profiles.xHandle,
      bio: profiles.bio,
      image_url: profiles.imageUrl,
      x_follower_count: profiles.xFollowerCount,
      slug: profiles.slug,
      created_at: profiles.createdAt,
      updated_at: profiles.updatedAt,
    })
    .from(profiles)
    .where(
      and(
        or(eq(profiles.profileType, "reserved"), eq(profiles.nodeType, "kol")),
        xHandle ? inArray(profiles.xHandle, handles) : or(nameIs(first, rest.join(" ")), inArray(profiles.xHandle, handles)),
      ),
    )
    .orderBy(sql`${profiles.xFollowerCount} desc nulls last`)
    .limit(limit);
  if (rows.length === 0) return { profiles: [], source: null };
  return { profiles: (rows as unknown as Profile[]).map(withRenderableImage), source: "database" };
}

/** A nomination as the search results render it (the `search/nominations` route's contract). */
export interface SearchNominationResult {
  id: string;
  title: string;
  href: string;
  podcast_id: string;
  podcast_name: string;
  podcast_slug: string;
  podcast_image_url: string | null;
  /** Canonical `@handle`; null for an X-less nominee (link through `href`). */
  x_handle: string | null;
  speaker_slug: string | null;
  speaker_name: string;
  speaker_first_name: string | null;
  speaker_last_name: string | null;
  speaker_image_url: string | null;
  signatures_count: number;
  first_signed_at: string;
  latest_signed_at: string;
  source: "speaker" | "podcast";
}

function toSearchResult(n: RankedNomination, source: "speaker" | "podcast"): SearchNominationResult | null {
  const guest = n.nominee.slug || n.nominee.xHandle;
  if (!guest) return null;
  return {
    id: `${n.podcast.id}:${n.nominee.id}`,
    title: `Get ${n.nominee.name} on ${n.podcast.name}`,
    href: `/podcasts/${n.podcast.slug}/guests/${guest}`,
    podcast_id: n.podcast.id,
    podcast_name: n.podcast.name,
    podcast_slug: n.podcast.slug,
    podcast_image_url: n.podcast.imageUrl,
    x_handle: toHandle(n.nominee.xHandle),
    speaker_slug: n.nominee.slug,
    speaker_name: n.nominee.name,
    speaker_first_name: n.nominee.name,
    speaker_last_name: null,
    speaker_image_url: n.nominee.imageUrl,
    signatures_count: n.votes,
    first_signed_at: n.firstVoteAt ?? "",
    latest_signed_at: n.lastVoteAt ?? "",
    source,
  };
}

const normalizeText = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const strongMatch = (query: string, candidate: string) => {
  const q = normalizeText(query);
  const c = normalizeText(candidate);
  return Boolean(q && c && c.includes(q));
};

/**
 * Nominations matching a free-text query (`page` from 1): the best speaker and the best show
 * search finds, each one's nominations (`listNominationsForSpeaker` / `listNominationsForPodcast`),
 * merged with the stronger match's group first. Hidden pairs are in neither list (SQL).
 */
export async function searchNominations(db: Db, { query, page = 1, limit = 6 }: { query: string; page?: number; limit?: number }): Promise<{ nominations: SearchNominationResult[]; total: number }> {
  const [speakers, shows] = await Promise.all([searchSpeakers(db, { name: query, limit: 1 }), searchPodcasts(db, { query, limit: 1 })]);
  const topSpeaker = speakers.profiles[0];
  const topPodcast = shows.podcasts[0];
  const [bySpeaker, byPodcast] = await Promise.all([
    topSpeaker?.id ? listNominationsForSpeaker(db, { nomineeProfileId: topSpeaker.id, limit: limit * 2 }) : Promise.resolve([] as RankedNomination[]),
    topPodcast?.id ? listNominationsForPodcast(db, { podcastId: topPodcast.id, limit: limit * 2 }) : Promise.resolve([] as RankedNomination[]),
  ]);
  const speakerGroup = bySpeaker.map((n) => toSearchResult(n, "speaker")).filter((n): n is SearchNominationResult => n !== null);
  const podcastGroup = byPodcast.map((n) => toSearchResult(n, "podcast")).filter((n): n is SearchNominationResult => n !== null);

  const primary = query.trim().startsWith("@")
    ? "speaker"
    : podcastGroup.length > 0 && topPodcast?.name && strongMatch(query, topPodcast.name)
      ? "podcast"
      : speakerGroup.length > 0 && topSpeaker && strongMatch(query, personName(topSpeaker.first_name, topSpeaker.last_name))
        ? "speaker"
        : podcastGroup.length >= speakerGroup.length
          ? "podcast"
          : "speaker";
  const groups = primary === "speaker" ? [speakerGroup, podcastGroup] : [podcastGroup, speakerGroup];

  const byId = new Map<string, SearchNominationResult & { score: number }>();
  groups.forEach((group, g) =>
    group.forEach((n, i) => {
      const score = (g === 0 ? 1000 : 250) - i * 25 + n.signatures_count;
      const seen = byId.get(n.id);
      if (seen) seen.score += score;
      else byId.set(n.id, { ...n, score });
    }),
  );
  const offset = (page - 1) * limit;
  const nominations = Array.from(byId.values())
    .sort((a, b) => b.score - a.score || b.signatures_count - a.signatures_count || Date.parse(b.latest_signed_at) - Date.parse(a.latest_signed_at))
    .slice(offset, offset + limit)
    .map(({ score: _score, ...n }) => n);
  return { nominations, total: byId.size };
}

/** Index (or re-index) a podcast; an effect of a podcast write. False when it did not land (logged). */
export async function indexPodcast(podcast: Parameters<typeof indexPodcastDocument>[1]): Promise<boolean> {
  return (await indexPodcastDocument(await getSearchClient(), podcast)).success;
}

/** Index (or re-index) a speaker; an effect of a profile write. False when it did not land (logged). */
export async function indexSpeaker(speaker: UserIdentity & { id: string }): Promise<boolean> {
  return (await indexSpeakerDocument(await getSearchClient(), speaker)).success;
}

/** Index a person `profiles` just made or found (`createPersonFromWeb`, `findOrCreatePerson`): their row, nulls dropped. */
export async function indexPerson(person: PersonRow): Promise<boolean> {
  return indexSpeaker({
    id: person.id,
    slug: person.slug,
    first_name: person.first_name ?? undefined,
    last_name: person.last_name ?? undefined,
    x_handle: person.x_handle ?? undefined,
    bio: person.bio ?? undefined,
    image_url: person.image_url ?? undefined,
    x_follower_count: person.x_follower_count ?? undefined,
  });
}
