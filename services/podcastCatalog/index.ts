/**
 * The external podcast catalog: a show found by its RSS feed URL (the partner API's resolve and
 * process routes). The show's own reads and rankings are `services/podcasts` and `services/discovery`.
 */
export { FEED_URL_MAX_LENGTH, feedUrlCandidates, findPodcastByFeedUrl, type FeedLookup, type FeedPodcast } from "./feedUrl";
