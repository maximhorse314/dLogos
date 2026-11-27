/**
 * ONE REGISTRY for every list size on the browse indexes (/podcasts,
 * /speakers, /explore, /nominations) — the `lib/nomination/pageLimits.ts` rule
 * applied to pages that used to declare `GRID_PAGE`/`SHELF_DOMAINS` inline.
 *
 * `*Pool` is how many rows the server READS so that any sort and any domain
 * filter can be answered from one read (the RPC ranks by one key); `*Page` is
 * how many the first paint RENDERS. Everything else is the smallest size the
 * component draws.
 */
export const PODCASTS_INDEX_LIMITS = {
  /** All-time top shows: the sortable/filterable pool behind the grid + shelves. */
  gridPool: 60,
  gridPage: 12,
  /** The 30-day ranking joined on as `votes30d` — wider than the grid so a
   *  missing row genuinely means zero votes this month. */
  trendingWindow: 48,
  emerging: 12,
  closer: 6,
  /** The N domains with the most real matches become shelves (/explore's 3, doubled). */
  shelfDomains: 5,
  shelfMin: 3,
} as const;

export const SPEAKERS_INDEX_LIMITS = {
  gridPool: 60,
  gridPage: 12,
  trending: 24,
  hottest: 12,
  closer: 6,
  shelfMin: 3,
} as const;

export const EXPLORE_LIMITS = {
  gridPool: 24,
  gridPage: 12,
  /** 7-day counts joined onto the pool as `votes7d`. */
  week: 48,
  rising: 12,
  newest: 24,
  podcasts: 10,
  speakers: 12,
  questions: 10,
  shelfDomains: 3,
  shelfMin: 3,
  closer: 6,
} as const;

export const NOMINATIONS_INDEX_LIMITS = {
  /** Each sort's own ranking (trending, most voted, newest): the grid and its "Show all". */
  gridPool: 60,
  gridPage: 12,
  /** "New nominations": the newest ranking's first rows not already in the grid's first page. */
  newRail: 12,
  questions: 10,
  /** The N domains with the most trending matches become shelves (/podcasts' 5). */
  shelfDomains: 5,
  shelfMin: 3,
  closer: 6,
} as const;
