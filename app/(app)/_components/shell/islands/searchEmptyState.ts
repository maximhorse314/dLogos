import { useEffect, useState } from "react";
import type { Profile } from "@/interfaces/petition";
import { profileUrl } from "@/lib/seo/profileUrl";
import { imageUrlOr } from "@/lib/images/renderable";
import { loadSearchPodcasts, loadSearchSpeakers, loadSearchTrending } from "./shellActions";

/**
 * Where a search row goes. `hard` skips the App route: a speaker without a slug
 * can only be opened by the Pages profile (the App profile is keyed on slug alone).
 */
export type Target = { href: string; hard?: boolean };

export function speakerTarget(speaker: Pick<Profile, "slug" | "username" | "x_handle">): Target | null {
  if (speaker.slug) return { href: profileUrl(speaker.slug) };
  const username = speaker.username || speaker.x_handle?.replace("@", "");
  return username ? { href: profileUrl(username), hard: true } : null;
}

/** One tile of the ⌘K empty state's "what's hot" rows. */
export interface SearchEmptyTile {
  key: string;
  name: string;
  /** Hover title, e.g. the podcast a nomination is on. */
  title: string;
  target: Target;
  image: string | null;
  /** Nominations only: the show's artwork, pinned to the avatar's corner so the
   *  tile reads as "this person on this show", not as a speaker. */
  badgeImage?: string | null;
  /** Nominations only: the show's name, for the badge's initial when its art is missing. */
  badgeName?: string | null;
}

export interface SearchEmptyRows {
  nominations: SearchEmptyTile[];
  speakers: SearchEmptyTile[];
  podcasts: SearchEmptyTile[];
}

// Long enough that closing and reopening the overlay never refetches; the rows
// are a taste of what is hot, not a live ticker.
const STALE_MS = 5 * 60 * 1000;

type Named = { first_name?: string | null; last_name?: string | null; x_handle?: string | null };
const fullName = (p: Named) => `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim() || p.x_handle || "";
/** Avatars keep `null` for "no image", so the row can draw initials instead. */
const avatar = (url: string | null | undefined) => (url ? imageUrlOr(url) : null);

async function fetchTrendingNominations(): Promise<SearchEmptyTile[]> {
  const result = await loadSearchTrending();
  if (!result.success) throw new Error(result.error ?? "trending_failed");
  const tiles: SearchEmptyTile[] = [];
  for (const n of result.data ?? []) {
    const slug = n.nominee?.slug || n.x_handle;
    if (!n.podcast?.slug || !slug || !n.nominee) continue;
    tiles.push({
      key: `${n.podcast.id}:${n.nominee_profile_id}`,
      name: fullName(n.nominee),
      title: `${fullName(n.nominee)} on ${n.podcast.name}`,
      target: { href: `/podcasts/${n.podcast.slug}/guests/${slug}` },
      image: avatar(n.nominee.image_url),
      badgeImage: avatar(n.podcast.image_url),
      badgeName: n.podcast.name ?? null,
    });
  }
  return tiles;
}

// The speaker and podcast rows are the discovery rankings (shellActions), which leave hidden
// nominations out of the list and the counts.
async function fetchHotSpeakers(): Promise<SearchEmptyTile[]> {
  const result = await loadSearchSpeakers();
  if (!result.success) throw new Error(result.error ?? "speakers_failed");
  const tiles: SearchEmptyTile[] = [];
  for (const k of result.data ?? []) {
    const target = speakerTarget({ slug: k.slug, x_handle: k.xHandle || undefined });
    if (!target) continue;
    tiles.push({ key: k.id, name: k.name, title: k.name, target, image: k.imageUrl });
  }
  return tiles;
}

async function fetchRisingPodcasts(): Promise<SearchEmptyTile[]> {
  const result = await loadSearchPodcasts();
  if (!result.success) throw new Error(result.error ?? "podcasts_failed");
  return (result.data ?? []).map((p) => {
    const name = p.name || "Untitled Podcast";
    return { key: p.id, name, title: name, target: { href: `/podcasts/${p.slug}` }, image: imageUrlOr(p.imageUrl) };
  });
}

const FETCHERS: Record<keyof SearchEmptyRows, () => Promise<SearchEmptyTile[]>> = {
  nominations: fetchTrendingNominations,
  speakers: fetchHotSpeakers,
  podcasts: fetchRisingPodcasts,
};

// The chrome mounts no client data library (SearchOverlayHost), so the rows are
// cached here, per page load: one answer per row for STALE_MS. A failed row is
// not kept, so the next open asks again.
const cache = new Map<keyof SearchEmptyRows, { at: number; rows: Promise<SearchEmptyTile[]> }>();

function loadRow(row: keyof SearchEmptyRows): Promise<SearchEmptyTile[]> {
  const hit = cache.get(row);
  if (hit && Date.now() - hit.at < STALE_MS) return hit.rows;
  const rows = FETCHERS[row]().catch(() => {
    cache.delete(row);
    return [];
  });
  cache.set(row, { at: Date.now(), rows });
  return rows;
}

const NONE: SearchEmptyRows = { nominations: [], speakers: [], podcasts: [] };

/** Fetched once when the overlay opens; a failed or empty row simply hides. */
export function useSearchEmptyState(enabled: boolean): SearchEmptyRows {
  const [rows, setRows] = useState<SearchEmptyRows>(NONE);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    for (const row of Object.keys(FETCHERS) as (keyof SearchEmptyRows)[]) {
      void loadRow(row).then((tiles) => {
        if (live) setRows((prev) => ({ ...prev, [row]: tiles }));
      });
    }
    return () => {
      live = false;
    };
  }, [enabled]);

  return rows;
}

/** Tests only: forget the cached rows. */
export function resetSearchEmptyStateCache() {
  cache.clear();
}
