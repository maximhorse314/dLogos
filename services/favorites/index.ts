export { addFavorite, favoriteQuery, favoritesPageQuery, getFavorite, listFavorites, removeFavorite, type FavoriteSpec, type FavoriteTable } from "./core";
export {
  PODCAST_FAVORITE,
  addPodcastFavorite,
  favoritePodcastsQuery,
  isPodcastFavorite,
  listFavoritePodcasts,
  listFavoritePodcastsWithStats,
  removePodcastFavorite,
  toFavoritePodcast,
} from "./podcasts";
export { SPEAKER_FAVORITE, addSpeakerFavorite, getSpeakerFavorite, isSpeakerFavorite, listSpeakerFavorites, removeSpeakerFavorite, speakerFavoritesQuery, toSpeakerFavorite } from "./speakers";
export {
  NOMINATION_FAVORITE,
  addNominationFavorite,
  ensureNominationFavorite,
  isNominationFavorite,
  listNominationFavorites,
  nominationFavoriteQuery,
  nominationFavoritesQuery,
  removeNominationFavorite,
  toNominationFavorite,
} from "./nominations";
export { listFavoriteSlugs } from "./slugs";
export { getFavoritesStamp } from "./stamp";
export type * from "./types";
