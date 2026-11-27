import { useEffect, useState } from "react";
import { normalizeCategorySlugs } from "@/constants/categories";
import { lookupSpinSlugs } from "@/app/_shared/sections/play/actions";
import { getAvatarImageUrl } from "@/utils/utils";
import { unwrapProxiedImage } from "@/lib/images/renderable";
import { lanesForCategories } from "@/lib/spin/research/lanes";
import { toSpeaker } from "@/lib/spin/data";
import type { SpinShow, SpinSpeaker } from "@/lib/spin/types";

/**
 * Search beyond the pool. Settings search the machine's own people and shows first; anyone else is
 * looked up on dLogos through the same Elasticsearch routes the site's search uses (a GET typeahead,
 * actions.md §6), so a fan can pick any real person or show and spin them. Everyone returned already
 * has a page, so a vote can land. A shared link's people and shows are looked up by a Server Action.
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

/** Answers this tab already has, by kind and query: a query typed again answers at once. */
const answers = new Map<string, Array<SpinSpeaker | SpinShow>>();

/** dLogos people or shows for a settings search. Quiet below two characters and while the panel is closed. */
export function useDlogosSearch(kind: "speakers", query: string, enabled: boolean): DlogosSearch<SpinSpeaker>;
export function useDlogosSearch(kind: "shows", query: string, enabled: boolean): DlogosSearch<SpinShow>;
export function useDlogosSearch(kind: "speakers" | "shows", query: string, enabled: boolean): DlogosSearch<SpinSpeaker | SpinShow> {
  const typed = query.trim();
  const q = useDebounced(typed, DEBOUNCE_MS);
  const on = enabled && q.length >= SEARCH_MIN_CHARS;
  const key = `${kind}:${q}`;
  const [result, setResult] = useState<{ key: string; items: Array<SpinSpeaker | SpinShow> | null; failed: boolean } | null>(null);

  useEffect(() => {
    if (!on || answers.has(key)) return undefined;
    const controller = new AbortController();
    const run = (attempt: number): Promise<void> =>
      (kind === "speakers" ? fetchSpeakers(q, controller.signal) : fetchShows(q, controller.signal))
        .then((items) => {
          answers.set(key, items);
          setResult({ key, items, failed: false });
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          if (attempt === 0) return run(1);
          setResult({ key, items: null, failed: true });
        });
    void run(0);
    return () => controller.abort();
  }, [on, key, kind, q]);

  const waiting = enabled && typed.length >= SEARCH_MIN_CHARS && typed !== q;
  const cached = answers.get(key);
  const mine = result?.key === key ? result : null;
  const items = cached ?? mine?.items ?? null;
  return {
    items: on && !waiting ? (items ?? []) : [],
    loading: waiting || (on && !items && !mine?.failed),
    failed: on && !waiting && Boolean(mine?.failed) && !items,
  };
}

export interface SlugLookup {
  speakers: SpinSpeaker[];
  shows: SpinShow[];
  /** Slugs dLogos answered "no such person or show" for. A request that failed is not here: it may work later. */
  notFound: { speakers: string[]; shows: string[] };
}

const NO_LOOKUP: SlugLookup = { speakers: [], shows: [], notFound: { speakers: [], shows: [] } };

/** The people and shows a shared link names by slug, looked up on dLogos (`lookupSpinSlugs`). Nothing is asked for empty lists. */
export function useSlugLookup(speakers: string[], shows: string[]): SlugLookup {
  const key = JSON.stringify([speakers, shows]);
  const [answer, setAnswer] = useState<{ key: string; lookup: SlugLookup } | null>(null);
  useEffect(() => {
    const [people, programs] = JSON.parse(key) as [string[], string[]];
    if (people.length === 0 && programs.length === 0) return undefined;
    let live = true;
    void lookupSpinSlugs({ speakers: people, shows: programs })
      .catch(() => null)
      .then((r) => {
        if (!live || !r?.success || !r.data) return;
        const found = r.data;
        setAnswer({
          key,
          lookup: {
            speakers: people.flatMap((slug) => {
              const row = found.speakers[slug];
              const sp = row ? speakerFromSearch(row) : null;
              return sp ? [sp] : [];
            }),
            shows: programs.flatMap((slug) => {
              const row = found.shows[slug];
              const sh = row ? showFromSearch(row) : null;
              return sh ? [sh] : [];
            }),
            notFound: {
              speakers: people.filter((slug) => found.speakers[slug] === null),
              shows: programs.filter((slug) => found.shows[slug] === null),
            },
          },
        });
      });
    return () => {
      live = false;
    };
  }, [key]);
  return answer?.key === key ? answer.lookup : NO_LOOKUP;
}
