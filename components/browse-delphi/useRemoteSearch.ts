import { useEffect, useRef, useState } from "react";
import { imageUrlOr } from "@/lib/images/renderable";
import { getAvatarImageUrl } from "@/utils/utils";
import { normalizeCategorySlugs, categoryDomainOf } from "@/constants/categories";
import type { BrowsePodcast, BrowseSpeaker } from "./types";
import type { ExploreNomination } from "@/components/explore-delphi/types";

/**
 * Real search for the browse pages, replacing a client-side `.includes()` over
 * whatever the SSR payload happened to contain.
 *
 * The distinction matters to a reader: filtering can only ever narrow the first
 * page of results, so a show that exists but was not in the payload simply did
 * not exist as far as the page was concerned. These endpoints search the whole
 * corpus.
 *
 * No new endpoints: these are the same three the navbar's SearchOverlay already
 * uses, so browse and the overlay cannot disagree about what exists.
 *
 * THE HONESTY RULE, the same one the nominate rails follow: a count we were not
 * given is UNKNOWN, never 0. The podcast and profile search endpoints return
 * identity only, so their results carry `countsKnown: false` and the cards omit
 * the fact row rather than printing "0 votes" over a show with thousands.
 */

export type SearchScope = "podcasts" | "speakers" | "everything";

export interface RemoteSearchState {
  podcasts: BrowsePodcast[];
  speakers: BrowseSpeaker[];
  nominations: ExploreNomination[];
  /** A request is in flight for the CURRENT query. */
  isSearching: boolean;
  /** The query the results belong to; "" when the page is in browse mode. */
  activeQuery: string;
  failed: boolean;
}

const MIN_CHARS = 2;
const DEBOUNCE_MS = 300;
const LIMIT = 24;

const EMPTY: RemoteSearchState = {
  podcasts: [],
  speakers: [],
  nominations: [],
  isSearching: false,
  activeQuery: "",
  failed: false,
};

/** The endpoint already resolves podcast artwork (`imageUrlOr` in services/podcastCatalog). */
function podcastArtwork(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw) return null;
  return raw;
}

/**
 * A profile's image_url arrives RAW and is very often a bare filename, which
 * `imageUrlOr` alone would turn into podcast placeholder artwork on a
 * human face — so it is resolved against the avatar bucket first (g66/g67).
 */
function speakerAvatar(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw) return null;
  const resolved = getAvatarImageUrl(raw);
  if (!resolved) return null;
  try {
    return imageUrlOr(resolved);
  } catch {
    return null;
  }
}

function domainsOf(categories: string[]): string[] {
  const out = categories.map((slug) => categoryDomainOf(slug)).filter((d): d is string => Boolean(d));
  return Array.from(new Set(out));
}

export function podcastFromSearch(row: Record<string, unknown>): BrowsePodcast | null {
  const id = typeof row.id === "string" ? row.id : null;
  const name = typeof row.name === "string" ? row.name : null;
  const slug = typeof row.slug === "string" ? row.slug : null;
  if (!id || !name || !slug) return null;
  const categories = normalizeCategorySlugs(
    Array.isArray(row.categories) ? row.categories.filter((c): c is string => typeof c === "string") : [],
  );
  return {
    id,
    name,
    slug,
    image: podcastArtwork(row.image_url),
    // Search returns identity, not counts. Zero would be a claim about the show.
    nominations: 0,
    votes: 0,
    votes30d: 0,
    countsKnown: false,
    categories,
    domains: domainsOf(categories),
    href: `/podcasts/${slug}`,
  };
}

export function speakerFromSearch(row: Record<string, unknown>): BrowseSpeaker | null {
  const id = typeof row.id === "string" ? row.id : null;
  if (!id) return null;
  const first = typeof row.first_name === "string" ? row.first_name : "";
  const last = typeof row.last_name === "string" ? row.last_name : "";
  const username = typeof row.username === "string" ? row.username : "";
  // `profiles` has no `name` column; compose it (g140).
  const name = [first, last].filter(Boolean).join(" ").trim() || username;
  if (!name) return null;
  const slug = typeof row.slug === "string" ? row.slug : null;
  const handle = typeof row.x_handle === "string" ? row.x_handle.replace(/^@/, "").toLowerCase() : "";
  return {
    id,
    slug,
    xHandle: handle,
    name,
    image: speakerAvatar(row.image_url),
    votes: 0,
    votes7d: 0,
    followers: typeof row.x_follower_count === "number" ? row.x_follower_count : 0,
    countsKnown: false,
    categories: [],
    domains: [],
    // Slug-first: an X-less speaker has no handle to link by (d10).
    href: `/profiles/${slug || handle}`,
  };
}

export function nominationFromSearch(row: Record<string, unknown>): ExploreNomination | null {
  const podcastId = typeof row.podcast_id === "string" ? row.podcast_id : null;
  const podcastName = typeof row.podcast_name === "string" ? row.podcast_name : null;
  const guest = typeof row.speaker_name === "string" ? row.speaker_name : null;
  const href = typeof row.href === "string" ? row.href : null;
  if (!podcastId || !podcastName || !guest || !href) return null;
  const handle = typeof row.x_handle === "string" ? row.x_handle.replace(/^@/, "").toLowerCase() : "";
  const slug = typeof row.speaker_slug === "string" ? row.speaker_slug : "";
  return {
    // Keyed on slug-or-handle: two X-less nominees on one show would collide on
    // an empty handle (the duplicate-React-key bug from /explore).
    id: `${podcastId}:${slug || handle || guest}`,
    podcastId,
    guest,
    guestImage: speakerAvatar(row.speaker_image_url),
    xHandle: handle,
    // Threaded so a vote cast from a SEARCH RESULT locks the pair like every
    // other card's does: the flow keys the speaker on `slug || x_handle`, so a
    // handle-only row loses an X-less nominee to the picker (see
    // ExploreNominationCard.toSignatureTarget).
    nomineeSlug: slug || null,
    podcast: podcastName,
    podcastSlug: typeof row.podcast_slug === "string" ? row.podcast_slug : "",
    podcastImage: podcastArtwork(row.podcast_image_url),
    // This endpoint DOES carry a real count, unlike the other two.
    votes: typeof row.signatures_count === "number" ? row.signatures_count : 0,
    votes7d: 0,
    tags: [],
    domains: [],
    href,
  };
}

async function getJson(url: string, signal: AbortSignal): Promise<Record<string, unknown> | null> {
  const res = await fetch(url, { signal });
  const json = await res.json();
  if (!res.ok || json?.success === false) return null;
  return json?.data ?? null;
}

/**
 * Debounced, scoped search. Every request is aborted when the query moves on,
 * so a slow early keystroke cannot land after a fast later one and repaint the
 * grid with stale results.
 */
export function useRemoteSearch(query: string, scope: SearchScope): RemoteSearchState {
  const tooShort = (q: string) => q.trim().length < MIN_CHARS;
  // Searching is shown from the first keystroke, not from when the request leaves, so typing
  // reads as searching rather than as a page that has stopped responding. Set while rendering
  // the new query, not in the effect.
  const [state, setState] = useState<RemoteSearchState>(() =>
    tooShort(query) ? EMPTY : { ...EMPTY, isSearching: true },
  );
  const [syncedFor, setSyncedFor] = useState({ query, scope });
  if (syncedFor.query !== query || syncedFor.scope !== scope) {
    setSyncedFor({ query, scope });
    setState(tooShort(query) ? EMPTY : (cur) => ({ ...cur, isSearching: true, failed: false }));
  }
  const seq = useRef(0);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < MIN_CHARS) return;

    const mine = ++seq.current;
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      const wantPodcasts = scope === "podcasts" || scope === "everything";
      const wantSpeakers = scope === "speakers" || scope === "everything";
      const wantNominations = scope === "everything";
      const q = encodeURIComponent(trimmed);

      try {
        const [podcastData, speakerData, nominationData] = await Promise.all([
          wantPodcasts ? getJson(`/api/v2/podcasts?search=${q}&limit=${LIMIT}`, controller.signal) : null,
          wantSpeakers
            ? // skipAutoCreate is load-bearing: without it this route Apify-CREATES
              // a profile for a handle-shaped query, so typing would mint rows (j200).
              getJson(
                `/api/v2/profiles/search?name=${q}&limit=${LIMIT}&skipAutoCreate=true`,
                controller.signal,
              )
            : null,
          wantNominations
            ? getJson(`/api/v2/search/nominations?q=${q}&limit=12`, controller.signal)
            : null,
        ]);

        if (mine !== seq.current) return;

        const podcastRows = Array.isArray((podcastData as { podcasts?: unknown })?.podcasts)
          ? ((podcastData as { podcasts: Record<string, unknown>[] }).podcasts)
          : [];
        // This one returns the array as `data` itself, not under a key.
        const speakerRows = Array.isArray(speakerData) ? (speakerData as Record<string, unknown>[]) : [];
        const nominationRows = Array.isArray((nominationData as { nominations?: unknown })?.nominations)
          ? ((nominationData as { nominations: Record<string, unknown>[] }).nominations)
          : [];

        setState({
          podcasts: podcastRows.map(podcastFromSearch).filter((p): p is BrowsePodcast => p !== null),
          speakers: speakerRows.map(speakerFromSearch).filter((s): s is BrowseSpeaker => s !== null),
          nominations: nominationRows
            .map(nominationFromSearch)
            .filter((n): n is ExploreNomination => n !== null),
          isSearching: false,
          activeQuery: trimmed,
          failed: false,
        });
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError" || mine !== seq.current) return;
        // Surfaced, never swallowed: an empty grid that means "search broke"
        // must not look like "nothing matched".
        setState({ ...EMPTY, activeQuery: trimmed, failed: true });
      }
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, scope]);

  return state;
}
