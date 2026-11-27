import type { RankNominationsQuery, RankPodcastsQuery, RankSpeakersQuery, RankedNomination, RankedPodcast, RankedSpeaker, TopShowEpisode } from "@/services/discovery";

/**
 * ONE SAVED PAGE PER DETAIL ROUTE (docs/playbooks/caching.md §4).
 *
 * Each entry is the route (its path with `[param]` segments) and what its `generateStaticParams`
 * returns: the one page built at deploy, which turns on saved pages for every other URL of the
 * route after its first visit. Every route with URL params whose content is the same for everyone
 * has an entry, and its page is picked by a query at build time (the most popular, else the most
 * recent), so every environment builds a page its own database has. A failed, slow or empty pick
 * builds `SAMPLE` instead: no page has that slug, so it prerenders the route's not-found page, and
 * the route's App Shell (the saved-page path) is built as usual. Cache Components refuses an empty
 * list. Only a per-viewer screen names a fixed id (`viewerScreen`), which no one's page has.
 */

/** A slug no page has: the pick's fallback. */
export const SAMPLE = "__saved-page-sample__";
/** How long a pick may take before the build moves on with `SAMPLE`. */
export const PICK_TIMEOUT_MS = 15_000;
/**
 * `SAVED_PAGES_FORCE_SAMPLE=1` builds every route's not-found sample, as a failed pick does: the check
 * that a slow or down database at deploy still builds (docs/playbooks/caching.md §4).
 */
const FORCE_SAMPLE = "SAVED_PAGES_FORCE_SAMPLE";

type Params = Record<string, string>;

/**
 * The query's page, else `fallback`. Never throws and never waits past `timeoutMs`: a build must
 * not fail because the database is slow or down.
 */
export async function pickSavedPage<P extends Params>(
  route: string,
  query: () => Promise<P | null>,
  fallback: P,
  timeoutMs = PICK_TIMEOUT_MS,
): Promise<[P]> {
  if (process.env[FORCE_SAMPLE] === "1") {
    console.warn(`[saved pages] ${route}: ${FORCE_SAMPLE} is set; building the not-found sample`);
    return [fallback];
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${timeoutMs} ms`)), timeoutMs);
  });
  try {
    const picked = await Promise.race([query(), timeout]);
    if (picked) return [picked];
    console.warn(`[saved pages] ${route}: no page to pick; building the not-found sample`);
  } catch (error) {
    console.warn(`[saved pages] ${route}: the pick failed; building the not-found sample`, {
      error: error instanceof Error ? error.message : error,
    });
  } finally {
    clearTimeout(timer);
  }
  return [fallback];
}

const discovery = () => import("@/app/_shared/lib/discovery");

/**
 * The rankings the four picks read (the shell's bundle reads the same ones, `app/_shared/lib/shellReads.ts`,
 * and applies the same `pick*` to them, so the root prefetch names the page the build saved).
 */
export const PICK_QUERIES = {
  nomination: { sort: "votes", limit: 5 },
  podcast: { sort: "votes", limit: 1 },
  profile: { sort: "votes", limit: 5 },
  episode: { sort: "votes", limit: 5 },
} as const satisfies { nomination: RankNominationsQuery; podcast: RankPodcastsQuery; profile: RankSpeakersQuery; episode: RankPodcastsQuery };

/** The most-voted show (the `/podcasts` index's all-time ranking). */
export const pickPodcast = (rows: readonly RankedPodcast[]): { slug: string } | null => (rows[0]?.slug ? { slug: rows[0].slug } : null);

/** The most-voted show and nominee pair with both slugs (the nomination ranking every index uses). */
export function pickNomination(rows: readonly RankedNomination[]): { slug: string; xHandle: string } | null {
  const top = rows.find((r) => r.podcast.slug && (r.nominee.slug || r.nominee.xHandle));
  return top ? { slug: top.podcast.slug, xHandle: top.nominee.slug || top.nominee.xHandle } : null;
}

/** The most-voted nominee with a profile slug (the `/speakers` index's all-time ranking). */
export function pickProfile(rows: readonly RankedSpeaker[]): { slug: string } | null {
  const top = rows.find((r) => r.slug);
  return top?.slug ? { slug: top.slug } : null;
}

/** The newest episode of the most-voted show that has one (episodes have no popularity count of their own). */
export const pickEpisode = (episode: TopShowEpisode | null): { slug: string; episodeSlug: string } | null =>
  episode ? { slug: episode.podcastSlug, episodeSlug: episode.slug } : null;

export const topPodcast = async () => pickPodcast(await (await discovery()).rankedPodcasts(PICK_QUERIES.podcast));
export const topNomination = async () => pickNomination(await (await discovery()).rankedNominations(PICK_QUERIES.nomination));
export const topProfile = async () => pickProfile(await (await discovery()).rankedSpeakers(PICK_QUERIES.profile));
// One statement: the ranking's first five and the first of them with a dated episode.
export const topEpisode = async () => pickEpisode(await (await discovery()).topShowNewestEpisode(PICK_QUERIES.episode));

/** The newest published post (posts have no read count; the `/blog` index's first card). */
export async function topBlogPost(): Promise<{ slug: string } | null> {
  const { readBlogIndex } = await import("@/app/(app)/blog/_lib/reads");
  const [top] = (await readBlogIndex({ categorySlug: null, tagSlug: null, page: 1 })).posts;
  return top?.slug ? { slug: top.slug } : null;
}

/** The most-voted open poll, else the most-voted decided one (the `/polls` board's order). */
export async function topPoll(): Promise<{ slug: string } | null> {
  const { readPublicPolls } = await import("@/app/_shared/sections/polls/reads");
  const polls = (await readPublicPolls(20)).filter((p) => p.slug);
  const top = polls.find((p) => p.status === "open") ?? polls[0];
  return top ? { slug: top.slug } : null;
}

/**
 * The most recent event whose form lives under `prefix` (`live`, `events/`), at the first of its
 * show's slugs this database has (an event names the production slug, then staging's).
 */
async function topEvent(prefix: string): Promise<{ slug: string; path: string } | null> {
  const [{ PODCAST_EVENTS }, { readPodcastGate }] = await Promise.all([
    import("@/constants/podcastEvents"),
    import("@/app/(app)/podcasts/[slug]/_lib/loaders"),
  ]);
  const events = PODCAST_EVENTS.filter((e) => e.path.startsWith(prefix)).sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt));
  for (const event of events) {
    for (const slug of event.podcastSlugs) if (await readPodcastGate(slug)) return { slug, path: event.path };
  }
  return null;
}

/** The live panel's show (the event whose form is at `/live`). */
export async function topLiveEvent(): Promise<{ slug: string } | null> {
  const top = await topEvent("live");
  return top && { slug: top.slug };
}

/** The most recent named event (`/events/<key>`) and its show. */
export async function topNamedEvent(): Promise<{ slug: string; eventKey: string } | null> {
  const top = await topEvent("events/");
  return top && { slug: top.slug, eventKey: top.path.slice("events/".length) };
}

/** The saved page's path: `route` with its `[param]` segments filled from `params`; `null` for the not-found sample. */
export function savedPagePath(route: string, params: Params): string | null {
  if (Object.values(params).includes(SAMPLE)) return null;
  return route.replace(/\[(\w+)\]/g, (_, name: string) => encodeURIComponent(params[name] ?? ""));
}

const picked = <P extends Params>(route: string, query: () => Promise<P | null>, fallback: P) => ({
  route,
  kind: "picked" as const,
  params: () => pickSavedPage(route, query, fallback),
});

/**
 * A per-viewer screen: its shell is the frame and the skeleton, its content is read in the browser
 * (and the skeleton's fit in a viewer hole), so nothing saved is private. Its one page is an id
 * that is no one's (the nil UUID).
 */
const viewerScreen = (route: string) => ({
  route,
  kind: "viewer" as const,
  params: async (): Promise<[{ id: string }]> => [{ id: "00000000-0000-4000-8000-000000000000" }],
});

export const SAVED_PAGES = {
  nomination: picked("/podcasts/[slug]/guests/[xHandle]", topNomination, { slug: SAMPLE, xHandle: SAMPLE }),
  podcast: picked("/podcasts/[slug]", topPodcast, { slug: SAMPLE }),
  profile: picked("/profiles/[slug]", topProfile, { slug: SAMPLE }),
  episode: picked("/podcasts/[slug]/episodes/[episodeSlug]", topEpisode, { slug: SAMPLE, episodeSlug: SAMPLE }),
  blogPost: picked("/blog/[slug]", topBlogPost, { slug: SAMPLE }),
  poll: picked("/polls/[slug]", topPoll, { slug: SAMPLE }),
  // The event routes: the live panel and a named event (constants/podcastEvents.ts).
  liveEvent: picked("/podcasts/[slug]/live", topLiveEvent, { slug: SAMPLE }),
  namedEvent: picked("/podcasts/[slug]/events/[eventKey]", topNamedEvent, { slug: SAMPLE, eventKey: SAMPLE }),
  pledgeComplete: viewerScreen("/pledges/[id]/complete"),
  pledgeUpdateCard: viewerScreen("/pledges/[id]/update-card"),
} as const;
