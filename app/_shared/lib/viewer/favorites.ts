import { callService } from "@/lib/services/callService";
import { getFavoritesStamp, listFavoritePodcastsWithStats, listNominationFavorites, listSpeakerFavorites, type FavoriteTopNominee } from "@/services/favorites";
import { getFavoriteEpisodesStamp, listFavoriteEpisodes } from "@/services/episodes";
import { imageUrlOr } from "@/lib/images/renderable";
import {
  normalizeEpisodeRows,
  toEpisodeFavoriteItems,
  toNominationFavoriteItems,
  toSpeakerFavoriteItems,
} from "@/utils/favoriteItems";

/**
 * The signed-in viewer's "Your Favorites" list for the App Router sidebar (read by the viewer's
 * Server Action, `actions.ts`): the three favourite lists of `services/favorites` (podcasts with
 * their live numbers and top three nominees, speakers, nominations) and the hearted episodes
 * (`services/episodes` `listFavoriteEpisodes`), read on the server in one pass. The profile id
 * comes from the verified identity cookie, never the request. Any single list failing renders the
 * others (logged).
 *
 * The browser keeps the last answer (`ViewerProvider`, the browser tier `keptViewer.ts`) with its stamp
 * (`getFavoritesStamp` + `getFavoriteEpisodesStamp`: what the favourites are). When the stamp it
 * sends is still the viewer's, the lists are not read again and the answer says so (`items:
 * null`); any add or remove, from any page, tab or device, changes the stamp.
 */

export type SidebarFavoriteType = "podcasts" | "speakers" | "nominations" | "episodes";

export type SidebarTopNominee = FavoriteTopNominee;

export interface SidebarFavorite {
  /** Unique across types (`${type}-${id}`), the list key. */
  key: string;
  type: SidebarFavoriteType;
  id: string;
  name: string;
  logo: string;
  /** Podcast artwork badge on a nomination's avatar. */
  badgeLogo?: string;
  /** That podcast's name: the badge's initial when the artwork is missing or fails. */
  badgeName?: string;
  creator: string;
  href: string;
  /** ms epoch — sort key for "Recents". */
  addedAt: number;
  nomineesCount?: number;
  votesCount?: number;
  topNominees?: SidebarTopNominee[];
}

const PODCASTS_LIMIT = 10;
const SPEAKERS_LIMIT = 10;
const NOMINATIONS_LIMIT = 50;
const EPISODES_LIMIT = 12;

/** The viewer's lists, or null: the browser's copy (the `known` stamp) is current. `stamp` is
 *  null when the answer must not be kept (the stamp or a list failed to read). */
export interface SidebarFavoritesAnswer {
  stamp: string | null;
  items: SidebarFavorite[] | null;
}

async function settle<T>(label: string, failed: string[], run: () => Promise<T[]>): Promise<T[]> {
  try {
    return await run();
  } catch (error) {
    console.error(`[sidebar] ${label} favorites failed`, error);
    failed.push(label);
    return [];
  }
}

async function loadPodcasts(profileId: string): Promise<SidebarFavorite[]> {
  const { data: shows } = await callService(listFavoritePodcastsWithStats, { profileId, limit: PODCASTS_LIMIT });
  return shows.map((show) => ({
    key: `podcasts-${show.id}`,
    type: "podcasts",
    id: show.id,
    name: show.name || "Untitled Podcast",
    logo: imageUrlOr(show.image_url, "") ?? "",
    creator: show.host || "Podcast",
    href: `/podcasts/${show.slug}`,
    // The favourite's own timestamp, so Recents orders by when the fan starred it.
    addedAt: new Date(show.favorited_at).getTime(),
    nomineesCount: show.nomineesCount,
    votesCount: show.votesCount,
    topNominees: show.topNominees,
  }));
}

async function loadSpeakers(profileId: string): Promise<SidebarFavorite[]> {
  const { data: favorites } = await callService(listSpeakerFavorites, { profileId, limit: SPEAKERS_LIMIT });
  return toSpeakerFavoriteItems(favorites).map((item) => ({
    key: `speakers-${item.id}`,
    type: "speakers",
    id: item.id,
    name: item.name,
    logo: item.logo,
    creator: item.creator,
    href: item.href,
    addedAt: item.dateAdded.getTime(),
  }));
}

async function loadNominations(profileId: string): Promise<SidebarFavorite[]> {
  const { data: favorites } = await callService(listNominationFavorites, { profileId, limit: NOMINATIONS_LIMIT });
  return toNominationFavoriteItems(favorites).map((item) => ({
    key: `nominations-${item.id}`,
    type: "nominations",
    id: item.id,
    name: item.name,
    logo: item.logo,
    badgeLogo: item.badgeLogo,
    badgeName: item.badgeName,
    creator: item.creator,
    href: item.href,
    addedAt: item.dateAdded.getTime(),
  }));
}

async function loadEpisodes(profileId: string): Promise<SidebarFavorite[]> {
  const { data } = await callService(listFavoriteEpisodes, { profileId, limit: EPISODES_LIMIT });
  return toEpisodeFavoriteItems(normalizeEpisodeRows(data as unknown as Array<Record<string, unknown>>)).map((item) => ({
    key: `episodes-${item.id}`,
    type: "episodes",
    id: item.id,
    name: item.name,
    logo: item.logo,
    creator: item.creator,
    href: item.href,
    addedAt: item.dateAdded.getTime(),
  }));
}

async function loadStamp(profileId: string): Promise<string | null> {
  try {
    const [favorites, episodes] = await Promise.all([
      callService(getFavoritesStamp, { profileId }),
      callService(getFavoriteEpisodesStamp, { profileId }),
    ]);
    return `${favorites.data}|${episodes.data}`;
  } catch (error) {
    console.error("[sidebar] favorites stamp failed", error);
    return null;
  }
}

/**
 * All four lists, newest first (the sidebar's default "Recents" order), unless `known` (the stamp
 * of the browser's copy) is still current. The stamp is read before the lists, so a change made
 * while they are read leaves a stamp that no longer matches, never a kept copy that is behind.
 */
export async function loadSidebarFavorites(profileId: string, known: string | null): Promise<SidebarFavoritesAnswer> {
  const stamp = await loadStamp(profileId);
  if (stamp !== null && stamp === known) return { stamp, items: null };
  const failed: string[] = [];
  const lists = await Promise.all([
    settle("podcast", failed, () => loadPodcasts(profileId)),
    settle("speaker", failed, () => loadSpeakers(profileId)),
    settle("nomination", failed, () => loadNominations(profileId)),
    settle("episode", failed, () => loadEpisodes(profileId)),
  ]);
  return { stamp: failed.length ? null : stamp, items: lists.flat().sort((a, b) => b.addedAt - a.addedAt) };
}
