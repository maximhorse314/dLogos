// DEPRECATED (architecture v2, 2026-10-12): TanStack/SWR cache plumbing; App Router code holds no client data cache (CLAUDE.md §3 rule 8). Do not use from app/. See docs/features/api/route-ledger.md.
import { PODCAST_ACTIVITY_LIMIT } from "@/lib/podcast/defaults";

/**
 * Tanstack Query key factories for the guest nomination page.
 *
 * Keys must be identical between getServerSideProps (setQueryData/prefetchQuery)
 * and the corresponding useQuery calls in the component. Centralising them here
 * eliminates the risk of subtle mismatches that would break SSR hydration.
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const guestPageKeys = {
  nomination: (slug: string, xHandle: string) =>
    ["nomination", slug, xHandle] as const,

  podcast: (slug: string) =>
    ["podcast", slug] as const,

  signatureCount: (podcastId: string, xHandle: string) =>
    ["signatureCount", podcastId, xHandle] as const,

  topTopics: (podcastId: string, xHandle: string) =>
    ["topTopics", podcastId, xHandle] as const,

  topQuestions: (podcastId: string, xHandle: string) =>
    ["topQuestions", podcastId, xHandle] as const,

  /** Who shared the link a visitor arrived on (?ref=), for the welcome modal. */
  inviter: (podcastId: string, nomineeKey: string, code: string) =>
    ["nominationInviter", podcastId, nomineeKey, code] as const,

  nominationMetadata: (podcastId: string, xHandle: string) =>
    ["nominationMetadata", podcastId, xHandle] as const,

  nominationMedia: (podcastId: string, xHandle: string) =>
    ["nominationMedia", podcastId, xHandle] as const,

  /** How many approved media rows EXIST, not how many the first page carried.
   *  Seeded from the sections bundle's `total_media`, which the RPC counts
   *  before it slices — a slice length here would pin "show more" shut. */
  nominationMediaTotal: (podcastId: string, xHandle: string) =>
    ["nominationMediaTotal", podcastId, xHandle] as const,

  nominationLinks: (podcastId: string, xHandle: string) =>
    ["nominationLinks", podcastId, xHandle] as const,

  otherNominees: (podcastId: string, xHandle: string) =>
    ["otherNominees", podcastId, xHandle] as const,

  nominationSponsors: (podcastId: string, xHandle: string) =>
    ["nominationSponsors", podcastId, xHandle] as const,

  crossPodcastVotes: (xHandle: string) =>
    ["crossPodcastVotes", xHandle] as const,

  userSignature: (podcastId: string, xHandle: string, profileId: string) =>
    ["userSignature", podcastId, xHandle, profileId] as const,

  signerStats: (podcastId: string, xHandle: string, inviteCode: string) =>
    ["signerStats", podcastId, xHandle, inviteCode] as const,

  /** Total shares of this nomination (the stats card). SSR-seeded from the core
   *  bundle's `shares_count`. */
  sharesCount: (podcastId: string, nomineeKey: string) =>
    ["nominationSharesCount", podcastId, nomineeKey] as const,

  /** Page views of this nomination (the stats card). SSR-seeded from the core
   *  bundle's `page_views_count`; the view TRACKER invalidates this after it
   *  records a hit, which is why it is its own entry rather than a prop. */
  pageViewsCount: (podcastId: string, nomineeKey: string) =>
    ["nominationPageViews", podcastId, nomineeKey] as const,

  /** Admin-uploaded hero-carousel slides. SSR-seeded from the core bundle's
   *  `share_templates` so HeroSection knows on first paint whether to render the
   *  carousel or the default block — that swap was the page's largest CLS. */
  customShareTemplates: (podcastId: string, nomineeKey: string) =>
    ["nominationCustomShareTemplates", podcastId, nomineeKey] as const,

  /** The podcast's host profile rows behind the hero badge. Keyed on the
   *  handles themselves (normalized + order-preserving) because that list IS the
   *  question being asked, and two different host pairs are different answers. */
  hostProfiles: (handles: Array<string | null | undefined>) =>
    [
      "hostProfiles",
      handles
        .map((h) => (h ? h.replace(/^@/, "").toLowerCase() : ""))
        .join(","),
    ] as const,

  /**
   * The Supporters section's three lists (useNominationSignaturesInfinite),
   * each its own `useInfiniteQuery` entry. `filter` distinguishes them because
   * "all", "featured" and "comments" are different predicates over the same
   * table, not pages of one list — same reasoning as `topicsKeys.list`'s
   * `source`/`type`. getServerSideProps seeds "all" and "featured" (the
   * Featured tab's own SSR bug); "comments" is fetched client-side only,
   * matching the per-type topics lists. The identifier is normalized (no `@`,
   * lowercase) because it is either an x_handle or a profile slug depending on
   * the nominee, and two spellings of the same one must not split the cache.
   */
  nominationSignatures: (
    podcastId: string,
    nomineeKey: string,
    filter: "all" | "featured" | "comments",
  ) =>
    [
      "nominationSignatures",
      podcastId,
      nomineeKey.replace(/^@/, "").toLowerCase(),
      filter,
    ] as const,

  /**
   * The Boosting tab's data (summary + capped list + the viewer's own amount),
   * all from ONE get_nomination_page_boosting SSR call. Read-only on the
   * client (useQuery with `enabled: false`, same pattern as `signerStats`
   * above) — there is no client-side refetch endpoint, matching this page's
   * boost-related data being SSR-only now.
   */
  nominationBoosting: (podcastId: string, nomineeKey: string) =>
    ["nominationBoosting", podcastId, nomineeKey] as const,
} as const;

/**
 * Tanstack Query key factories for the podcast detail page
 * (pages/podcasts/[slug]/index.tsx).
 *
 * Keys must be identical between getServerSideProps (setQueryData) and the
 * useQuery/useInfiniteQuery calls in the section components that will
 * consume this hydrated cache (a later stage — see lib/load-podcast-detail.ts
 * for the SSR bundle these key). Every paginated section (nominations,
 * topics, media) uses the same page-object shape: { data: T[], pagination:
 * { page, limit, total_count, total_pages } }. `media` covers BOTH
 * podcast_embedded_media asset types ('media' and 'link') as one mixed list —
 * see the get_podcast_page_bundle migration comment for why there's no
 * separate `links` key.
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const podcastPageKeys = {
  nominations: (podcastId: string) => ["podcastPage", podcastId, "nominations"] as const,
  media: (podcastId: string) => ["podcastPage", podcastId, "media"] as const,
  /** Podcast-wide "Featured Fans" leaderboard (top_fans section) — bundle's
   *  "top_fans" key, a plain top-10 list (no pagination/infinite query). */
  topFans: (podcastId: string) => ["podcastPage", podcastId, "topFans"] as const,
  /**
   * Activity feed (usePodcastActivity). Every input that changes WHICH rows the
   * endpoint returns is part of the key: the page size, and the guest scoping
   * the nomination page uses. Without them the podcast-wide feed and one guest's
   * feed would share an entry and overwrite each other — the exact bug
   * buildPodcastActivityUrl's own comment describes on the URL side.
   * Handles are normalized (no @, lowercase) to match that URL builder, so two
   * spellings of one handle can't split the cache.
   */
  activityFeed: (
    podcastId: string,
    opts: {
      limit?: number;
      speakerProfileId?: string | null;
      speakerXHandle?: string | null;
    } = {},
  ) =>
    [
      "podcastPage",
      podcastId,
      "activityFeed",
      // Both callers always pass an explicit limit; this fallback exists only so
      // the key is total, and it reads the same constant they do rather than a
      // literal that can silently drift out of step with it.
      opts.limit ?? PODCAST_ACTIVITY_LIMIT,
      opts.speakerProfileId ?? null,
      opts.speakerXHandle ? opts.speakerXHandle.replace(/^@/, "").toLowerCase() : null,
    ] as const,
  /** Latest Episodes section (RSS/episodes-table backed). SSR-seeded page 1
   *  like nominations/media — see useRssEpisodesInfinite. */
  episodes: (podcastId: string) => ["podcastPage", podcastId, "episodes"] as const,
} as const;

/**
 * Canonical key for the topics/questions infinite list (useTopicsInfinite), used
 * both by guest-nomination pages and the podcast-wide "Shape What Gets Discussed"
 * section. This is the ONE key builder for this cache entry — getServerSideProps
 * (setQueryData) and useTopicsInfinite (useInfiniteQuery) must both call it so SSR
 * hydration lands on the same entry the component reads.
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const topicsKeys = {
  list: (
    podcastId: string,
    opts: {
      source?: "user" | "ai";
      type?: "statement" | "question";
      speakerXHandle?: string;
      speakerProfileId?: string;
      sort?: "most_upvoted" | "trending" | "most_recent";
      accessToken?: string | null;
    } = {},
  ) =>
    [
      "topics",
      podcastId,
      // Every optional field is coerced to `null` rather than left `undefined`
      // — a `getServerSideProps` caller that omits all of them (the podcast-wide
      // "All" tab seed) would otherwise produce an `undefined` array element,
      // which Next.js refuses to serialize into page props.
      opts.source ?? null,
      opts.type ?? null,
      opts.speakerXHandle ?? null,
      opts.speakerProfileId ?? null,
      opts.sort ?? "most_upvoted",
      opts.accessToken ?? null,
    ] as const,

  /**
   * The V3 hero's top-topic preview cards — a small standalone list (top 3
   * user-sourced by votes) deliberately NOT sharing `list`'s entry: it has its
   * own sort and its own `source=user` filter, so it is a different answer, and
   * a filter change in the topics section must not disturb the hero.
   *
   * getServerSideProps seeds the ANONYMOUS entry (accessToken null) from the
   * bundle's `hero_topics`, which is the entry a crawler and any signed-out
   * visitor read. A signed-in viewer keys on their own token and fetches fresh
   * (their `has_voted` differs) — correct, and the SSR entry stays valid for
   * everyone else.
   */
  hero: (podcastId: string, accessToken?: string | null) =>
    ["topics", podcastId, "hero", accessToken ?? null] as const,
} as const;


/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const kpisKeys = {
  // BLD-2242 — admin Product KPI dashboard (vote-to-share by page).
  // "all" (no day window) is a valid duration alongside 1/7/30.
  summary: (duration: number | "all") => ["admin", "kpis", "summary", duration] as const,
  nominations: (
    mode: string,
    days: number | "all",
    podcastId: string | null,
    nomineeProfileId: string | null,
    search: string,
    page: number,
    limit: number
  ) => ["admin", "kpis", "nominations", mode, days, podcastId, nomineeProfileId, search, page, limit] as const,
} as const;

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const episodeKeys = {
  saves: (episodeId: string) => ["episode", "saves", episodeId] as const,
  myWatchlist: () => ["episode", "my-watchlist"] as const,
  /** Sidebar favorites list; invalidate via the prefix on save toggles. */
  favoriteEpisodesAll: ["episode", "favorite-episodes"] as const,
  favoriteEpisodes: (userId: string) => ["episode", "favorite-episodes", userId] as const,
  podcastEpisodes: (podcastId: string) => ["episode", "podcast-episodes", podcastId] as const,
  podcastProcessed: (podcastId: string) => ["episode", "podcast-processed", podcastId] as const,
  myRating: (episodeId: string) => ["episode", "my-rating", episodeId] as const,
  transcript: (episodeId: string) => ["episode", "transcript", episodeId] as const,
} as const;

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const profileSearchKeys = {
  /** Passive display lookup: name → profile avatar (normalized lowercase name). */
  avatarByName: (name: string) => ["profile-search", "avatar", name] as const,
  /** Speaker search as the Cmd+K overlay runs it (GET /api/v2/profiles/search), normalized lowercase. */
  speakers: (q: string) => ["profile-search", "speakers", q] as const,
} as const;

/**
 * Cmd+K overlay empty-state rows (trending nominations, hot speakers, rising podcasts).
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const searchEmptyKeys = {
  trendingNominations: () => ["search-empty", "trending-nominations"] as const,
  hotSpeakers: () => ["search-empty", "hot-speakers"] as const,
  risingPodcasts: () => ["search-empty", "rising-podcasts"] as const,
} as const;

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const nominationFavoriteKeys = {
  all: ["nomination-favorites"] as const,
  list: (userId: string) => ["nomination-favorites", "list", userId] as const,
  status: (userId: string, podcastId: string, identifier: string) =>
    ["nomination-favorites", "status", userId, podcastId, identifier] as const,
} as const;

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const fanHomeKeys = {
  all: ["fan-home"] as const,
  /** A podcast's nomination board — the source of real vote counts. */
  podcastNominations: (podcastId: string) => ["fan-home", "podcast-nominations", podcastId] as const,
  /** The signed-in fan's own activity, used to resolve the checklist steps. */
  myActivity: (username: string) => ["fan-home", "my-activity", username] as const,
  /** The global activity feed, filtered client-side to the fan's campaigns. */
  campaignUpdates: () => ["fan-home", "campaign-updates"] as const,
  /** Authoritative vote status across the fan's whole board (batched by 50). */
  myVotes: (email: string, ids: string) => ["fan-home", "my-votes", email, ids] as const,
  /** The fan's own completed boosts, every nomination, one read. */
  myBoosts: (email: string) => ["fan-home", "my-boosts", email] as const,
  /**
   * Live activity behind the board + suggestion cards, batched.
   *
   * The id list is part of the key for the same reason `myVotes`'s is: a board
   * that gains a campaign must not be served an answer computed before it
   * existed.
   */
  cardActivity: (ids: string) => ["fan-home", "card-activity", ids] as const,
} as const;

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const podcasterClaimKeys = {
  all: ["podcaster-claim"] as const,
  /** Topic + question counts for the show a host is claiming on /for-hosts. */
  topicCounts: (podcastId: string) => ["podcaster-claim", "topic-counts", podcastId] as const,
} as const;

/**
 * PLEDGING (P5-R1b). The backer's own reads, the two public ones, and the admin tools.
 *
 * `pledgeKeys` and `adminPledgeKeys` are separate roots rather than one nested tree, deliberately:
 * the dashboard invalidates its own list after a revocation and must not evict the admin release
 * queue, and an admin tool refreshing its queue must not evict a fan's contract. One shared prefix
 * would put both mistakes a single careless `invalidateQueries` away.
 *
 * EVERY AUTHED KEY CARRIES THE ACCESS TOKEN, which the SWR keys these replace also did. It is not
 * decoration: the token is the identity these responses are scoped to, so two accounts in one
 * browser session (sign out, sign in as someone else) would otherwise read each other's pledges out
 * of the cache. The token is a cache dimension, not a fetch detail.
 */
/**
 * The nomination page's two pledge reads: the figures and the backer board.
 *
 * MOVED HERE FROM `components/nomination/useNominationPledgeData.ts`, where the hook's
 * own docstring recorded it as a scheduling compromise to be folded in (docs/tech-debt.md).
 * It is folded in now because getServerSideProps seeds both of these, and a key that lives
 * inside a component module is a key the server half has to import a component to spell.
 * Seed and read must produce the IDENTICAL array or the seed is dead weight and the
 * section fetches anyway, which is the whole failure this indirection exists to prevent.
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const nominationPledgeKeys = {
  all: ["nomination-pledges"] as const,
  stats: (podcastId: string, nomineeProfileId: string) =>
    [...nominationPledgeKeys.all, "stats", podcastId, nomineeProfileId] as const,
  leaderboard: (podcastId: string, nomineeProfileId: string, limit: number) =>
    [...nominationPledgeKeys.all, "leaderboard", podcastId, nomineeProfileId, limit] as const,
} as const;

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const pledgeKeys = {
  all: ["pledges"] as const,
  /** The caller's whole pledge history. */
  mine: (accessToken: string) => ["pledges", "mine", accessToken] as const,
  /** One pledge plus its transactions and events. */
  detail: (pledgeId: string, accessToken: string) =>
    ["pledges", "detail", pledgeId, accessToken] as const,
  /** The receipt list for one pledge (D10). */
  communications: (pledgeId: string, accessToken: string) =>
    ["pledges", "communications", pledgeId, accessToken] as const,
  /** Public: the verified-organization directory, so no token and one shared entry. */
  organizations: () => ["pledges", "organizations"] as const,
  /**
   * Public: one nomination's total and backer count (D7). The nominee identity is part of the key in
   * BOTH its forms, because an X-less nominee has only a profile id and a handle-only key would
   * collapse every one of them on a show into a single entry (S9's shape).
   */
  stats: (podcastId: string, xHandle: string | null, nomineeProfileId: string | null) =>
    ["pledges", "stats", podcastId, xHandle ?? "", nomineeProfileId ?? ""] as const,
  /** Public: the recent-pledges rotator. */
  recent: (limit: number) => ["pledges", "recent", limit] as const,
  /**
   * Public: one nomination's publishable pledge ACTIVITY rows (P6a U5).
   *
   * Distinct from `stats` above because the two read DIFFERENT PREDICATES on
   * purpose: `stats` is money and counts every countable pledge, this NAMES
   * people and therefore excludes the private and the failed. Sharing a cache
   * entry between them would let one surface answer with the other's set.
   */
  nominationActivity: (
    podcastId: string | null,
    nomineeKey: string | null,
    limit: number,
  ) => ["pledges", "nomination-activity", podcastId ?? "", nomineeKey ?? "", limit] as const,
  /**
   * Public: the top contributors a money badge shows on hover. `kind` separates the
   * pledge board (reads `pledge_on_leaderboard`) from the boost aggregation — the two
   * name people under different predicates and must not share a cache entry.
   */
  badgeTopContributors: (
    kind: "pledge" | "boost",
    podcastId: string,
    nomineeKey: string,
  ) => ["pledges", "badge-top", kind, podcastId, nomineeKey] as const,
} as const;

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const adminPledgeKeys = {
  all: ["admin", "pledges"] as const,
  list: (accessToken: string) => ["admin", "pledges", "list", accessToken] as const,
  queue: (accessToken: string) => ["admin", "pledges", "queue", accessToken] as const,
  disbursements: (accessToken: string) =>
    ["admin", "pledges", "disbursements", accessToken] as const,
  suggestions: (accessToken: string) => ["admin", "pledges", "suggestions", accessToken] as const,
  organizations: (accessToken: string) =>
    ["admin", "pledges", "organizations", accessToken] as const,
  observability: (accessToken: string) =>
    ["admin", "pledges", "observability", accessToken] as const,
  /** every.org search. The debounced term is in the key, so each term caches separately. */
  everyOrgSearch: (term: string, accessToken: string) =>
    ["admin", "pledges", "every-org-search", term, accessToken] as const,
  /**
   * Beneficiary assignments (P6a U9). `podcastId` is in the key because the route
   * narrows on it, so a per-show view and the whole list are different answers and
   * must not share an entry.
   */
  beneficiaries: (
    podcastId: string | null,
    accessToken: string,
    nomineeProfileId: string | null = null
  ) =>
    [
      "admin",
      "pledges",
      "beneficiaries",
      podcastId ?? "",
      nomineeProfileId ?? "",
      accessToken,
    ] as const,
  /**
   * The admin pledge settings row (today: the non-production beneficiary-freeze
   * override). Its own entry rather than a field on the beneficiaries answer,
   * because the Settings pane reads it with no podcast in hand.
   */
  settings: (accessToken: string) => ["admin", "pledges", "settings", accessToken] as const,
} as const;

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const nominationRecommendationKeys = {
  // Order-independent key: sort ids + normalized handles so any permutation of the
  // same picks resolves to one cache entry.
  list: (podcastIds: string[], xHandles: string[], limit: number) =>
    [
      "nominationRecommendations",
      [...podcastIds].sort().join(","),
      [...xHandles].map((h) => h.replace(/^@/, "").toLowerCase()).sort().join(","),
      limit,
    ] as const,
} as const;

/** @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/. */
export const adminHubKeys = {
  all: ["adminHub"] as const,
  overview: (key: string) => ["adminHub", key, "overview"] as const,
  seeding: (key: string) => ["adminHub", key, "seeding"] as const,
  cards: (key: string) => ["adminHub", key, "cards"] as const,
  milestones: (key: string) => ["adminHub", key, "milestones"] as const,
  notes: (key: string) => ["adminHub", key, "notes"] as const,
  links: (key: string) => ["adminHub", key, "links"] as const,
  managers: (key: string) => ["adminHub", key, "managers"] as const,
  /** A nomination's causes (pledge beneficiaries), read from the admin beneficiaries route. */
  causes: (key: string) => ["adminHub", key, "causes"] as const,
  /** The verified organization directory the Causes picker offers. Not per entity. */
  causeOrganizations: ["adminHub", "causeOrganizations"] as const,
  /** /admin Pledges: shows with pledging on and nominations with their own setting. Not per entity. */
  pledgeSwitches: ["adminHub", "pledgeSwitches"] as const,
  /** A nomination's invited and championing catalysts (GET /api/v2/admin/catalysts). */
  catalysts: (key: string) => ["adminHub", key, "catalysts"] as const,
  entity: (key: string) => ["adminHub", key] as const,
} as const;

/** Admin → Podcast index review panes (GET /api/v2/admin/podcast-index/*). */
export const podcastIndexKeys = {
  all: ["podcastIndexReview"] as const,
  speakers: () => ["podcastIndexReview", "speakers"] as const,
  identities: () => ["podcastIndexReview", "identities"] as const,
  hosts: () => ["podcastIndexReview", "hosts"] as const,
} as const;

/**
 * The site footer's trending nomination (GET /api/v2/explore/featured-nominations, the admin pins).
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const siteFooterKeys = {
  featured: ["siteFooter", "featuredNominations"] as const,
  /** Trending speakers + shows for the collage (GET /api/v2/kols, /api/v2/podcasts). */
  collage: ["siteFooter", "collage"] as const,
} as const;

/**
 * The nominate pair stage's teaser: well-known people on their real nominations.
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const nominationTeaserKeys = {
  all: ["nominationTeaser"] as const,
} as const;

/**
 * Spin (`/spin`): the admin-generated pool, and each pairing's real room of supporters.
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const spinKeys = {
  all: ["spin"] as const,
  pool: () => ["spin", "pool"] as const,
  room: (podcastId: string, nomineeSlug: string) => ["spin", "room", podcastId, nomineeSlug] as const,
  search: (kind: "speakers" | "shows", q: string) => ["spin", "search", kind, q] as const,
  /** A page's Spin: one side locked to the show or person the page is about (GET /api/v2/spin/scope). */
  scope: (kind: "podcast" | "speaker", id: string) => ["spin", "scope", kind, id] as const,
  /** One person or show a shared /spin link names by dLogos slug, looked up because this pool does not have them. */
  bySlug: (kind: "speakers" | "shows", slug: string) => ["spin", "bySlug", kind, slug] as const,
} as const;

/**
 * Swipe (/swipe). A room's crowd is read under `spinKeys.room`, shared with Spin.
 * @deprecated TanStack/SWR cache plumbing (architecture v2): no client data cache in app/.
 */
export const swipeKeys = {
  all: ["swipe"] as const,
  /**
   * The deck itself, for the embed (GET /api/v2/swipe/deck). /swipe seeds the whole-site one from its own
   * build-time read; a page scopes it to its show or its person (see `SwipeScope`).
   */
  deck: (scope: { podcastId?: string; nomineeProfileId?: string } = {}) =>
    ["swipe", "deck", scope.podcastId ?? "", scope.nomineeProfileId ?? ""] as const,
  /** Which of the deck's nominations this person already voted on, from the server. */
  prior: (email: string, deckSize: number) => ["swipe", "prior", email, deckSize] as const,
} as const;
