import type { PodcastPageConfig, PodcastPageSection } from "@/interfaces/podcast";

/**
 * V3 podcast page default sections. Guest Nominations and Latest Episodes are
 * visible by default; everything else is opt-in via the admin "Edit page
 * layout" modal. (Podcasts whose admins saved a layout before episodes went
 * default-on keep their snapshotted visibility until re-toggled.)
 *
 * This is the single source of truth for V3 section defaults — both the
 * page-render fallback (when page_config is NULL) and the admin modal import
 * from here. Do not redefine these constants elsewhere.
 */
export const DEFAULT_V3_SECTIONS: PodcastPageSection[] = [
  // The page's play modules open it, above the board: Kairon (the live band), then the Spin. Their orders sit
  // below zero so they also lead a page whose saved layout predates them (saved orders start at 0); an admin
  // moves them like any other section.
  { id: "activity_chiron",      visible: true,  order: -2 },
  { id: "spin",                 visible: true,  order: -1 },
  { id: "guest_suggestions",    visible: true,  order: 1 },
  // The Swipe deals the same guests one at a time, so it follows the board.
  { id: "swipe",                visible: true,  order: 2 },
  { id: "topics_questions",     visible: false, order: 3 },
  { id: "community_highlights", visible: false, order: 4 },
  { id: "spotlight",            visible: false, order: 5 },
  { id: "latest_episodes",      visible: true,  order: 6 },
  { id: "top_fans",             visible: false, order: 7 },
  { id: "dive_deeper",          visible: false, order: 8 },
  // Default ON, and last: the share section closes the page, directly above
  // the (non-manageable) "You Might Also Like" block.
  { id: "share",                visible: true,  order: 9 },
];

/**
 * DEFAULT_V3_SECTIONS numbered from 1, for a page_config write: the podcast PATCH route requires order >= 1, and
 * the defaults' play modules sit below zero.
 */
export function defaultV3SectionsForWrite(): PodcastPageSection[] {
  return [...DEFAULT_V3_SECTIONS].sort((a, b) => a.order - b.order).map((s, i) => ({ ...s, order: i + 1 }));
}

/**
 * V3 hero default toggles. Only the nominations and votes stats are on by
 * default — questions/fans stats and all three preview cards (Guests,
 * Topics, Fans) are off to keep the page focused on the nominate/vote
 * primary action.
 */
export const DEFAULT_V3_HERO: PodcastPageConfig["hero"] = {
  show_stats: true,
  show_stat_nominations: true,
  show_stat_votes: true,
  show_stat_questions: false,
  show_stat_fans: false,
  show_top_nominees: false,
  show_activity_feed: true,
  show_topics_questions: false,
  show_top_fans: false,
};

/**
 * V3 hero sub-section ordering. Activity feed renders above stats by default.
 */
export const DEFAULT_V3_HERO_SECTIONS: Array<{
  id: "stats" | "activity_feed";
  visible: boolean;
  order: number;
}> = [
  { id: "activity_feed", visible: true, order: 1 },
  { id: "stats",         visible: true, order: 2 },
];

/**
 * V2 podcast page default sections. Unchanged from previous behavior — moved
 * here so all defaults live in one file.
 */
export const DEFAULT_V2_SECTIONS: PodcastPageSection[] = [
  { id: "latest_episodes",      visible: true, order: 1 },
  { id: "community_highlights", visible: true, order: 2 },
  { id: "topics_questions",     visible: true, order: 3 },
  { id: "guest_suggestions",    visible: true, order: 4 },
  { id: "dive_deeper",          visible: true, order: 5 },
];

/** Pledge flow is off by default; admins opt in via the modal. */
export const DEFAULT_PLEDGE_ENABLED = false;

/**
 * Server page size for ONE type (statement | question) of the topics/questions
 * list, and the single source of that number.
 *
 * Two places must agree on it or the list silently loses rows:
 *  - `components/nomination/ShapeDiscussionSection.tsx` passes it as
 *    `useTopicsInfinite({ limit })`, which is what page 2+ requests
 *    (`?page=2&limit=<this>`).
 *  - `pages/podcasts/[slug]/index.tsx` forwards it to get_podcast_page_bundle
 *    as `p_limits.topics`, which is the size of the page-1 slice it seeds into
 *    that same cache entry.
 * If the seed were smaller than the client's limit, page 2 would start past the
 * rows the seed stopped at and skip everything in between.
 *
 * SIZED TO WHAT THE UI ACTUALLY SHOWS, not to "fetch everything once": the
 * section reveals INITIAL_PAGE_SIZE = 3 rows per tab and grows by PAGE_SIZE = 3
 * per "Show more" click. ShapeDiscussionSection runs BOTH per-type queries at
 * all times (the "All" tab is the two lists merged client-side), so 5 per type
 * = 10 rows behind a 3-row first render — three reveals before the client needs
 * page 2. It used to be 50, which shipped ~100 rows to render 3.
 */
export const TOPICS_PAGE_SIZE = 5;

/**
 * How many activity rows the podcast page's feed asks for, and the single
 * source of that number: it is part of the activity query key
 * (`podcastPageKeys.activityFeed`), so the SSR seed
 * (`assemblePodcastActivity({ limit })`) and the client hook
 * (`usePodcastActivity({ limit })`) must pass the same value or they land on
 * two different cache entries and the seed goes unread. The guest nomination
 * page's chiron uses this same constant on both of its sides for that reason.
 */
export const PODCAST_ACTIVITY_LIMIT = 20;
