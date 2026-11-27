import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { normalizeCategorySlugs } from "@/constants/categories";
import { spinKeys } from "@/lib/queryKeys";
import { getAvatarImageUrl } from "@/utils/utils";
import { unwrapProxiedImage } from "@/lib/images/renderable";
import { lanesForCategories } from "../research/lanes";
import { toSpeaker } from "./data";
import type { SpinShow, SpinSpeaker } from "./types";

/**
 * Search beyond the pool. Settings search the machine's own people and shows first; anyone else is
 * looked up on dLogos through the same Elasticsearch routes the site's search uses, so a fan can pick
 * any real person or show and spin them. Everyone returned already has a page, so a vote can land.
 */

export const SEARCH_MIN_CHARS = 2;
const SEARCH_LIMIT = 8;
const DEBOUNCE_MS = 250;

export interface SpeakerSearchRow {
  slug?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  bio?: string | null;
  x_handle?: string | null;
  image_url?: string | null;
  x_follower_count?: number | null;
}

export interface ShowSearchRow {
  id?: string | null;
  slug?: string | null;
  name?: string | null;
  host?: string | null;
  image_url?: string | null;
  categories?: string[] | null;
}

/** A person from dLogos search, in the pool's shape. People carry no categories on dLogos yet, so no lanes. */
export function speakerFromSearch(row: SpeakerSearchRow): SpinSpeaker | null {
  const name = [row.first_name, row.last_name].map((x) => (x ?? "").trim()).filter(Boolean).join(" ");
  if (!row.slug || !name) return null;
  return toSpeaker({
    key: row.slug,
    name,
    tagline: (row.bio ?? "").trim().slice(0, 80),
    // A bare filename is a file in the avatars bucket.
    imageUrl: getAvatarImageUrl(row.image_url) ?? "",
    dlogosSlug: row.slug,
    xHandle: row.x_handle ? row.x_handle.replace(/^@/, "") : null,
    lanes: [],
    followers: row.x_follower_count ?? undefined,
  });
}

/** A show from dLogos search, in the pool's shape, placed in lanes by its real categories. */
export function showFromSearch(row: ShowSearchRow): SpinShow | null {
  const name = (row.name ?? "").trim();
  if (!row.id || !row.slug || !name) return null;
  const categories = row.categories ?? [];
  return {
    key: row.slug,
    name,
    host: (row.host ?? "").trim(),
    // Some stored artwork is still an old proxied URL: the reels want its source.
    imageUrl: unwrapProxiedImage(row.image_url ?? ""),
    dlogosId: row.id,
    dlogosSlug: row.slug,
    categories: normalizeCategorySlugs(categories),
    lanes: lanesForCategories(categories),
  };
}

async function fetchSpeakers(q: string, signal?: AbortSignal): Promise<SpinSpeaker[]> {
  const params = new URLSearchParams({ limit: String(SEARCH_LIMIT), skipAutoCreate: "true" });
  // skipAutoCreate is load-bearing: without it a handle-like query makes the route create a profile.
  params.set(q.startsWith("@") ? "x_handle" : "name", q);
  const res = await fetch(`/api/v2/profiles/search?${params.toString()}`, { signal });
  const body = (await res.json()) as { success?: boolean; data?: SpeakerSearchRow[] };
  if (!res.ok || !body.success) throw new Error("spin_speaker_search_failed");
  return (body.data ?? []).map(speakerFromSearch).filter((x): x is SpinSpeaker => x !== null);
}

async function fetchShows(q: string, signal?: AbortSignal): Promise<SpinShow[]> {
  const res = await fetch(`/api/v2/podcasts?search=${encodeURIComponent(q)}&limit=${SEARCH_LIMIT}`, { signal });
  const body = (await res.json()) as { success?: boolean; data?: { podcasts?: ShowSearchRow[] } };
  if (!res.ok || !body.success) throw new Error("spin_show_search_failed");
  return (body.data?.podcasts ?? []).map(showFromSearch).filter((x): x is SpinShow => x !== null);
}

function useDebounced(value: string, ms: number): string {
  const [out, setOut] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setOut(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return out;
}

export interface DlogosSearch<T> {
  items: T[];
  /** Typing, or the request is out: the row shows skeletons. */
  loading: boolean;
  failed: boolean;
}

/** dLogos people or shows for a settings search. Quiet below two characters and while the panel is closed. */
export function useDlogosSearch(kind: "speakers", query: string, enabled: boolean): DlogosSearch<SpinSpeaker>;
export function useDlogosSearch(kind: "shows", query: string, enabled: boolean): DlogosSearch<SpinShow>;
export function useDlogosSearch(kind: "speakers" | "shows", query: string, enabled: boolean): DlogosSearch<SpinSpeaker | SpinShow> {
  const typed = query.trim();
  const q = useDebounced(typed, DEBOUNCE_MS);
  const on = enabled && q.length >= SEARCH_MIN_CHARS;
  const res = useQuery<Array<SpinSpeaker | SpinShow>>({
    queryKey: spinKeys.search(kind, q),
    queryFn: ({ signal }) => (kind === "speakers" ? fetchSpeakers(q, signal) : fetchShows(q, signal)),
    enabled: on,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const waiting = enabled && typed.length >= SEARCH_MIN_CHARS && typed !== q;
  return {
    items: on && !waiting ? res.data ?? [] : [],
    loading: waiting || (on && res.isFetching && !res.data),
    failed: on && !waiting && res.isError,
  };
}
