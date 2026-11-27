import type { FavoriteItem } from "@/lib/favorites/favoriteItem";
import type { KOLFavorite, NominationFavorite } from "@/interfaces/petition";
import { generateDisplayName } from "@/utils/utils";
import { profileUrl } from "@/lib/seo/profileUrl";
import { imageUrlOr, renderableImage } from "@/lib/images/renderable";

/**
 * Favorites → sidebar items, shared by the Pages sidebar's query hooks
 * (`hooks/queries/useFavorite*Query`) and the App Router sidebar's server
 * loader (`app/_shared/lib/viewer/favorites.ts`). Pure — no React, no
 * fetching — so a Server Component can import it.
 */

export type SidebarFavoriteItem = Omit<FavoriteItem, "type">;

/** Sidebar item for a favorited nomination: nominee avatar/name + a small
 *  podcast-artwork badge overlaid on the avatar's corner. */
export type NominationFavoriteItem = SidebarFavoriteItem & {
  /** Podcast artwork for the corner badge (proxied). Empty = no badge. */
  badgeLogo?: string;
  /** The podcast's name, for the badge's initial when it has no artwork. */
  badgeName?: string;
};

export interface FavoriteEpisodeRow {
  created_at: string;
  episode: {
    id: string;
    slug: string;
    title: string;
    image_url: string | null;
    podcast: { slug: string; name: string; image_url: string | null } | null;
  };
}

/** Canonical episode-page link for a favorite row. */
export function favoriteEpisodeHref(row: FavoriteEpisodeRow): string {
  return `/podcasts/${row.episode.podcast!.slug}/episodes/${row.episode.slug}`;
}

const one = (v: unknown) => (Array.isArray(v) ? v[0] : v);

/** Unwrap the PostgREST join arrays and drop rows without a resolvable
 *  episode. Shared by the favorites fetch and the profile watchlist view. */
export function normalizeEpisodeRows(rows: Array<Record<string, unknown>>): FavoriteEpisodeRow[] {
  return rows
    .map((r) => ({ ...r, episode: one(r.episode) }))
    .filter((r) => r.episode)
    .map((r) => {
      const episode = r.episode as FavoriteEpisodeRow["episode"];
      return { ...r, episode: { ...episode, podcast: one(episode.podcast) } };
    })
    .filter((r) => (r.episode as FavoriteEpisodeRow["episode"]).podcast?.slug) as unknown as FavoriteEpisodeRow[];
}

/** Canonical nomination-page link for a favorite (slug-first; legacy
 *  handle-only nominees keep working). Null when the row can't be linked. */
export function nominationFavoriteHref(favorite: NominationFavorite): string | null {
  const podcastSlug = favorite.podcast?.slug;
  const guestSegment = favorite.nominee?.slug || favorite.nominee?.x_handle?.replace(/^@/, "");
  if (!podcastSlug || !guestSegment) return null;
  return `/podcasts/${podcastSlug}/guests/${guestSegment}`;
}

export function toSpeakerFavoriteItems(favorites: KOLFavorite[]): SidebarFavoriteItem[] {
  return (
    favorites
      // X-less favorites have no handle — keep any row we can still name/link.
      .filter((f) => !!(f.x_handle || f.speaker?.slug))
      .map((favorite) => ({
        id: favorite.id,
        name: favorite.speaker ? generateDisplayName(favorite.speaker) : favorite.x_handle!,
        logo: renderableImage(favorite.speaker?.image_url, "person") ?? "",
        creator: favorite.speaker?.bio?.split(".")[0] || "Speaker",
        verified: false,
        active: false,
        dateAdded: new Date(favorite.created_at),
        // Slug-canonical profile link; legacy handle rows keep working.
        href: profileUrl(favorite.speaker?.slug || favorite.x_handle),
      }))
  );
}

export function toNominationFavoriteItems(favorites: NominationFavorite[]): NominationFavoriteItem[] {
  return favorites
    .map((favorite) => {
      const href = nominationFavoriteHref(favorite);
      if (!href || !favorite.nominee) return null;
      return {
        id: favorite.id,
        name: generateDisplayName(favorite.nominee),
        logo: renderableImage(favorite.nominee.image_url, "person") ?? "",
        badgeLogo: favorite.podcast?.image_url
          ? imageUrlOr(favorite.podcast.image_url, "")
          : "",
        badgeName: favorite.podcast?.name || undefined,
        creator: favorite.podcast?.name ? `on ${favorite.podcast.name}` : "Nomination",
        verified: false,
        active: false,
        dateAdded: new Date(favorite.created_at),
        href,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);
}

export function toEpisodeFavoriteItems(rows: FavoriteEpisodeRow[]): SidebarFavoriteItem[] {
  return rows.map((row) => ({
    id: row.episode.id,
    name: row.episode.title,
    logo: imageUrlOr(row.episode.image_url || row.episode.podcast?.image_url || "", ""),
    creator: row.episode.podcast?.name || "Episode",
    verified: false,
    active: false,
    dateAdded: new Date(row.created_at),
    href: favoriteEpisodeHref(row),
  }));
}
