import type { KOLFavorite, NominationFavorite as NominationFavoriteRow, UserIdentity } from "@/interfaces/petition";

/** A favourite show, as the cards, stars and pickers draw it. */
export interface FavoritePodcast {
  id: string;
  name: string;
  slug: string;
  image_url: string | null;
  host: string | null;
  /** When the fan favourited it. */
  favorited_at: string;
}

/** The speaker on a speaker favourite (the shared person shape). */
export type FavoriteSpeaker = UserIdentity;

/** A speaker favourite row, with its speaker when read with one. */
export type SpeakerFavorite = KOLFavorite;

/** A starred nomination, with its show and nominee when listed. */
export type NominationFavorite = NominationFavoriteRow;

/** One of a favourite show's top nominees, for the sidebar. */
export interface FavoriteTopNominee {
  first_name: string | null;
  last_name: string | null;
  x_handle: string | null;
  votes: number;
}

/** A favourite show with its live numbers (the sidebar). */
export interface FavoritePodcastWithStats extends FavoritePodcast {
  nomineesCount: number;
  votesCount: number;
  topNominees: FavoriteTopNominee[];
}

/** The viewer's three favourite lists, newest first (the sidebar's "Your Favorites"). */
export interface ViewerFavorites {
  podcasts: FavoritePodcastWithStats[];
  speakers: SpeakerFavorite[];
  nominations: NominationFavorite[];
}

/** A fan's favourites as slugs, newest first (the nominate picker's Favorites tab). */
export interface FavoriteSlugs {
  speakers: string[];
  shows: string[];
}
