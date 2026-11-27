// DEPRECATED (architecture v2, 2026-10-12): an SWR/TanStack client-data hook; App Router code reads on the server and writes through Server Actions (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { useQuery } from "@tanstack/react-query";
import { searchEmptyKeys } from "@/lib/queryKeys";
import { TRENDING_PERIOD_DAYS } from "@/constants/trending";
import { imageUrlOr } from "@/lib/images/renderable";
import { profileUrl } from "@/lib/seo/profileUrl";

/** @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only. */
export interface SearchEmptyTile {
  key: string;
  name: string;
  /** Hover title, e.g. the podcast a nomination is on. */
  title: string;
  href: string;
  image: string | null;
  /** Nominations only: the show's artwork, pinned to the avatar's corner so the
   *  tile reads as "this person on this show", not as a speaker. */
  badgeImage?: string | null;
}

const ROW_SIZE = 6;
// Long enough that closing and reopening the overlay never refetches; the
// rows are a taste of what is hot, not a live ticker.
const STALE_MS = 5 * 60 * 1000;

async function getJson(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to fetch ${url}`);
  const body = await res.json();
  return body?.data ?? {};
}

const fullName = (p: { first_name?: string | null; last_name?: string | null; x_handle?: string | null }) =>
  `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || p.x_handle || "";

async function fetchTrendingNominations(): Promise<SearchEmptyTile[]> {
  const data = await getJson(
    `/api/v2/nominations/hottest?limit=${ROW_SIZE}&days=${TRENDING_PERIOD_DAYS}&sort_by=trending`
  );
  const tiles: SearchEmptyTile[] = [];
  for (const n of data.nominations ?? []) {
    const slug = n.nominee?.slug || n.x_handle;
    if (!n.podcast?.slug || !slug || !n.nominee) continue;
    tiles.push({
      key: `${n.podcast.id}:${n.nominee_profile_id}`,
      name: fullName(n.nominee),
      title: `${fullName(n.nominee)} on ${n.podcast.name}`,
      href: `/podcasts/${n.podcast.slug}/guests/${slug}`,
      image: n.nominee.image_url ?? null,
      badgeImage: n.podcast.image_url ? imageUrlOr(n.podcast.image_url) : null,
    });
  }
  return tiles;
}

async function fetchHotSpeakers(): Promise<SearchEmptyTile[]> {
  const data = await getJson(
    `/api/v2/kols?sort_by=votes_count_period&period_days=${TRENDING_PERIOD_DAYS}&limit=${ROW_SIZE}`
  );
  const tiles: SearchEmptyTile[] = [];
  for (const k of data.kols ?? []) {
    // Same slug fallback the typed-search speaker rows use.
    const username = k.username || k.x_handle?.replace("@", "") || k.slug;
    if (!username) continue;
    const name = fullName(k);
    tiles.push({ key: k.id, name, title: name, href: profileUrl(username), image: k.image_url ?? null });
  }
  return tiles;
}

async function fetchRisingPodcasts(): Promise<SearchEmptyTile[]> {
  const data = await getJson(
    // The podcasts route names the window `days` (not period_days); without it
    // votes_count_period is the all-time total.
    `/api/v2/podcasts?sort_by=votes_count_period&days=${TRENDING_PERIOD_DAYS}&limit=${ROW_SIZE}`
  );
  const tiles: SearchEmptyTile[] = [];
  for (const p of data.podcasts ?? []) {
    if (!p.slug) continue;
    const name = p.name || "Untitled Podcast";
    tiles.push({
      key: p.id,
      name,
      title: name,
      href: `/podcasts/${p.slug}`,
      image: imageUrlOr(p.image_url),
    });
  }
  return tiles;
}

/**
 * Prefetched once when the overlay opens; a failed or empty row simply hides.
 * @deprecated SWR/TanStack client-data hook (architecture v2): read on the server, write through a Server Action. Pages and admin callers only.
 */
export function useSearchEmptyState(enabled: boolean) {
  const opts = { enabled, staleTime: STALE_MS, gcTime: 30 * 60 * 1000, retry: false } as const;
  const nominations = useQuery({ queryKey: searchEmptyKeys.trendingNominations(), queryFn: fetchTrendingNominations, ...opts });
  const speakers = useQuery({ queryKey: searchEmptyKeys.hotSpeakers(), queryFn: fetchHotSpeakers, ...opts });
  const podcasts = useQuery({ queryKey: searchEmptyKeys.risingPodcasts(), queryFn: fetchRisingPodcasts, ...opts });
  return {
    nominations: nominations.data ?? [],
    speakers: speakers.data ?? [],
    podcasts: podcasts.data ?? [],
  };
}
