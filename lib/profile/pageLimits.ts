/**
 * ONE REGISTRY for the profile page's first-page sizes (`/profiles/[slug]`, both views). The page's
 * bundles (`services/profiles` `getProfilePageContent`, the board) and the sections' swap actions read
 * these, so a first page and its "Show more" agree.
 */
export const PROFILE_PAGE_LIMITS = {
  /** "Where Fans Want X Next": the board's page ("Load More" adds one; the Pages hook's size). */
  board: 12,
  /** Newest public signatures named on each board row. */
  boardSignatures: 5,
  /** "Featured Fans" (`useSpeakerTopFans({ limit: 10 })`). */
  topFans: 10,
  /** "What People Are Saying" (`NominationEmbeddedMediaSection` at `scope="speaker"`). */
  voices: 12,
  /** The speaker's and the fan's activity feeds: one page. */
  activity: 10,
  /** The fan's favourite shows and speakers (`usePodcastFavorites(24)`, `useKOLFavorites(24)`). */
  favorites: 24,
  /** The fan's starred nominations (the newest 50). */
  nominationFavorites: 50,
  /** The fan's episode shelf: hearted episodes, ratings and comments, each. */
  episodeShelf: 12,
  /** "Recent Appearances": the newest public appearances (the podcast index). */
  appearances: 10,
} as const;
