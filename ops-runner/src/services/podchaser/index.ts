import { normalizeEpisodeGuid } from "@/constants/episodeGuid";
import { log } from "../../log";

/**
 * Podchaser: episode -> YouTube video resolution, ONE EPISODE AT A TIME.
 *
 * WHY PODCHASER AND NOT A MATCHER OF OUR OWN. Podcast RSS carries no YouTube
 * link (measured on the largest feeds), and resolving from a show's YouTube
 * channel does not work in the general case: channels carry clips, Shorts and
 * sometimes a different show entirely, and several top shows rewrite their video
 * titles so title matching cannot bind. Podchaser publishes a per-episode
 * mapping keyed by the episode's own RSS guid, which turns the whole problem
 * into a primary-key lookup with no similarity scoring and no review queue.
 *
 * WHY PER-EPISODE AND NOT PER-SHOW. Billing is QUERY POINTS = the sum of fields
 * returned, so a per-show "newest N episodes" fetch costs ~3 points per episode
 * RETURNED — ~32 points per show even when only one episode is new, and at 250
 * watched shows that multiplies out to several times the monthly budget. A
 * single episode(identifier: {id: <guid>, type: GUID, podcast: {...}}) lookup
 * measures 5 points flat and answers exactly the row being asked about. It also
 * removes the per-show fetch's blind spot: a "newest N" response can never
 * contain an older pending episode, so per-show sweeping would have walked back
 * catalogs stamping unresolvable misses at full price.
 *
 * GraphQL alias batching saves round trips and exactly zero quota — do not
 * reach for it to save budget.
 */

export interface PodchaserDeps {
  apiKey: string;
  fetch?: typeof fetch;
}

export interface EpisodeVideoLookup {
  /** Podchaser knows the episode at all. */
  found: boolean;
  youtubeId: string | null;
  youtubeUrl: string | null;
  pointsRemaining: number | null;
  queryCost: number | null;
}

const ENDPOINT = "https://api.podchaser.com/graphql";

/**
 * The identifier form is load-bearing. `podcasts(filters: {feedUrl: "..."})`
 * is SILENTLY IGNORED by Podchaser — it returns an arbitrary podcast and no
 * error — so identifier objects are the only safe way to address anything.
 * Note the input field is `id`, not `identifier`.
 */
const QUERY = `query EpisodeVideo($guid: String!, $rss: String!) {
  episode(identifier: {id: $guid, type: GUID, podcast: {id: $rss, type: RSS}}) {
    id
    youtubeMappings { youtubeId }
  }
}`;

function headerInt(res: Response, name: string): number | null {
  const raw = res.headers?.get?.(name);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function fetchEpisodeVideoByGuid(
  deps: PodchaserDeps,
  input: { guid: string; rssUrl: string },
): Promise<EpisodeVideoLookup> {
  const doFetch = deps.fetch ?? fetch;

  const res = await doFetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${deps.apiKey}`,
    },
    body: JSON.stringify({
      query: QUERY,
      variables: { guid: normalizeEpisodeGuid(input.guid), rss: input.rssUrl },
    }),
  });

  const pointsRemaining = headerInt(res, "x-podchaser-points-remaining");
  const queryCost = headerInt(res, "x-podchaser-query-cost");

  if (!res.ok) {
    throw new Error(`Podchaser HTTP ${res.status}`);
  }

  const body = (await res.json()) as {
    data?: { episode?: { id?: string; youtubeMappings?: { youtubeId?: string | null }[] | null } | null };
    errors?: { message?: string }[];
  };

  if (body.errors?.length) {
    // Surfaced rather than swallowed: Podchaser reports plan gating as a normal
    // GraphQL error ("Client is not authorized to view ..."), and a silently
    // empty result would read as "this episode has no video".
    throw new Error(`Podchaser: ${body.errors.map((e) => e.message).join("; ")}`);
  }

  const episode = body.data?.episode ?? null;
  const youtubeId = episode?.youtubeMappings?.[0]?.youtubeId ?? null;

  if (pointsRemaining !== null && pointsRemaining < 1000) {
    log.warn("podchaser query points running low", { pointsRemaining });
  }

  return {
    found: episode !== null,
    youtubeId,
    youtubeUrl: youtubeId ? `https://www.youtube.com/watch?v=${youtubeId}` : null,
    pointsRemaining,
    queryCost,
  };
}
