import {
  BLOG_POSTS,
  FEATURED_NOMINATIONS,
  NOMINEES,
  ORBIT_PODS,
  SHOW_TOP_SPEAKERS,
  SPEAKER_TOP_SHOWS,
  WALL_SHOWS,
  type BlogPost,
  type FeaturedNomination,
  type Nominee,
  type OrbitPod,
  type RelatedItem,
  type WallShow,
} from "./data";
import {
  ACTIVITY_ROWS,
  SNAPSHOT_AT,
  STATS_COMMUNITY,
  STATS_DIRECTORY,
  type ActivityRow,
  type PlatformStat,
} from "./signalData";
import { trendingShows, trendingSpeakers, type TrendingSpeaker } from "./trendingLogic";

/*
 * The landing's data shape and its authored fallback — pure (no React), split
 * out of `landingData.tsx` (which re-exports both) so server code can import
 * them: `lib/load-delphi-landing.ts` is reached from App Router Server
 * Components, and a module that calls `createContext` cannot be.
 */

export interface DelphiLandingData {
  nominees: Nominee[];
  featuredNominations: FeaturedNomination[];
  /** Real nominations from the last 7 days (live), all-time vote count kept
   *  for display — the /explore "rails show all-time, rank by the window"
   *  rule. Falls back to a plain most-voted slice if the live set is empty. */
  hotNominees: Nominee[];
  wallShows: WallShow[];
  orbitPods: OrbitPod[];
  showTopSpeakers: Record<string, RelatedItem[]>;
  speakerTopShows: Record<string, RelatedItem[]>;
  /** handle -> distinct shows with an open nomination. Absent = not counted. */
  speakerNominations: Record<string, number>;
  communityStats: PlatformStat[];
  directoryStats: PlatformStat[];
  activityRows: ActivityRow[];
  activityAsOf: string;
  blogPosts: BlogPost[];
  /** Real 7-day-trending podcasts/speakers — the same definition of
   *  "trending" /explore and /podcasts use, not a landing-local re-ranking. */
  trendingShows: WallShow[];
  trendingSpeakerList: TrendingSpeaker[];
}

export const FALLBACK_DELPHI_LANDING_DATA: DelphiLandingData = {
  nominees: NOMINEES,
  featuredNominations: FEATURED_NOMINATIONS,
  hotNominees: [...NOMINEES].sort((a, b) => b.votes - a.votes).slice(0, 6),
  wallShows: WALL_SHOWS,
  orbitPods: ORBIT_PODS,
  showTopSpeakers: SHOW_TOP_SPEAKERS,
  speakerTopShows: SPEAKER_TOP_SHOWS,
  // Derived from the snapshot rather than hand-written, so the fallback rail
  // states the same count the marks beside it show.
  speakerNominations: Object.fromEntries(
    Object.entries(SPEAKER_TOP_SHOWS).map(([handle, shows]) => [handle, shows.length]),
  ),
  communityStats: STATS_COMMUNITY,
  directoryStats: STATS_DIRECTORY,
  activityRows: ACTIVITY_ROWS,
  activityAsOf: SNAPSHOT_AT,
  blogPosts: BLOG_POSTS,
  trendingShows: trendingShows(WALL_SHOWS, 5),
  trendingSpeakerList: trendingSpeakers(NOMINEES, 6),
};
