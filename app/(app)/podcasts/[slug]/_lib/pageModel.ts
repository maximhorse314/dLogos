import { cache } from "react";
import type { PageViewerIdentity } from "@/app/_shared/lib/viewer/holes";
import type { Podcast, PodcastPageConfig } from "@/interfaces/podcast";
import { SITE_URL } from "@/lib/seo";
import type { SearchParams, UrlState } from "@/app/_shared/lib/urlState";
import { isPledgingUiHost } from "@/lib/pledging/hostname";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import {
  PODCAST_SECTION_REGISTRY,
  resolvePodcastSections,
  type PodcastSectionCanonicalId,
  type ResolvedPodcastSection,
} from "@/lib/podcast/sections";
import { createPodcastData, type PodcastData } from "./pageData";
import { loadPodcast } from "./loaders";
import { startPageReads } from "./firstWave";

/**
 * EVERY PAGE-LEVEL DECISION, MADE ONCE, FROM THE URL AND CACHED READS ONLY.
 *
 * The model is request-free (docs/playbooks/page.md §2): built from the route's slug and the
 * cached gate, never from identity, cookies, headers, the device or the query string. That is
 * what lets a region that renders from it land in the saved page. Holes that need the viewer,
 * the live counts or the clock read them themselves (`liveModel.ts`); a URL that names another
 * tab, sort or page is applied by the section's `SwapRegion` on hydration.
 */

const DEFAULT_ACTIVITY_FEED_SPEED = 30;

export interface HeroStatFlags {
  nominations: boolean;
  votes: boolean;
  questions: boolean;
  fans: boolean;
}

export interface PodcastPageModel extends UrlState {
  podcast: Podcast;
  /** The slug in the URL: every page statement is keyed by it. */
  routeSlug: string;
  /** Set only inside the page's viewer holes (`viewerHoles.tsx`): who they render for. */
  viewer?: PageViewerIdentity;
  /** The cached reads (`pageData.ts`) — `await model.data.nominations(n)`. */
  data: PodcastData;
  /**
   * The sections rendered, in order (`resolvePodcastSections`): the visible ones, plus the Featured Episode, less
   * Kairon while the older hero setting still hides it (`kaironOn`).
   */
  sections: ResolvedPodcastSection[];
  /** The layout shows the section (the Featured Episode renders regardless). */
  visible: (id: PodcastSectionCanonicalId) => boolean;
  titleFor: (id: PodcastSectionCanonicalId) => string | undefined;
  subtitleFor: (id: PodcastSectionCanonicalId) => string | undefined;
  /** Nav pills after "Overview": every visible section with a nav label. */
  navSections: { id: PodcastSectionCanonicalId; label: string }[];

  /** The stats line under the description (`hero_sections` "stats" not hidden), and which stats it states. */
  heroStatsLine: boolean;
  heroStats: HeroStatFlags;
  /** The hero's preview cards (`show_topics_questions` / `show_top_fans`). */
  heroTopicsCard: boolean;
  heroFansCard: boolean;
  activityFeedSpeed: number;

  /** Pledged money is shown on this deployment (`isPledgingUiHost(DEPLOYMENT_HOSTNAME)`, never the Host header). */
  pledgingUi: boolean;

  /** The canonical path and URL for this podcast. */
  canonicalHref: string;
  canonicalUrl: string;
  /** The deployment's site URL (`SITE_URL`), never the Host header. */
  origin: string;
  /** "Nominate a Guest": the App Router nominate flow on this podcast, returning here. */
  nominateHref: string;
}

/** The Pages route's legacy DOM ids → canonical ids (deep links), from the registry. */
export const PODCAST_SECTION_ALIASES: Record<string, string> = Object.fromEntries(
  Object.values(PODCAST_SECTION_REGISTRY).flatMap((entry) => (entry.aliases ?? []).map((alias) => [alias, entry.id])),
);

/** Always the default (`{}`): a cached section renders its default tab and page. */
const DEFAULT_URL_STATE: SearchParams = Object.freeze({}) as SearchParams;

/**
 * Whether Kairon (the live band) may show (`V3PodcastPage`'s `kaironOn`): its own section toggle decides once an
 * admin has saved it; until then a page that hid the feed through the older hero setting (the saved `hero_sections`
 * entry, else `show_activity_feed`) keeps it hidden.
 */
function kaironOn(config: PodcastPageConfig | null | undefined): boolean {
  if ((config?.sections ?? []).some((sec) => sec.id === "activity_chiron")) return true;
  const saved = config?.hero?.hero_sections;
  return saved?.length ? saved.find((sec) => sec.id === "activity_feed")?.visible !== false : config?.hero?.show_activity_feed !== false;
}

export function buildPodcastPageModel({ podcast, routeSlug }: { podcast: Podcast; /** The slug in the URL. */ routeSlug: string }): PodcastPageModel {
  // The Featured Episode is always rendered, whatever the layout says: the flagged episode
  // (`episodes.is_featured_on_pod`), else the show's newest.
  const sections = resolvePodcastSections(podcast.page_config?.sections, { alsoRender: ["spotlight"] }).filter(
    (s) => s.entry.id !== "kairon" || kaironOn(podcast.page_config),
  );
  const byId = new Map(sections.map((s) => [s.entry.id, s]));
  const canonicalHref = `/podcasts/${podcast.slug}`;
  const pagePath = `/podcasts/${routeSlug}`;
  const hero = podcast.page_config?.hero;

  return {
    podcast,
    routeSlug,
    data: createPodcastData({ slug: routeSlug, podcastId: podcast.id }),
    sections,
    visible: (id) => byId.has(id) && !byId.get(id)?.hiddenByLayout,
    titleFor: (id) => byId.get(id)?.title,
    subtitleFor: (id) => byId.get(id)?.subtitle,
    navSections: sections.flatMap(({ entry }) => (entry.nav ? [{ id: entry.id, label: entry.nav }] : [])),

    // `V3Hero`'s stats line: hero_sections still says whether it shows; its order no longer applies.
    heroStatsLine: hero?.hero_sections?.find((sec) => sec.id === "stats")?.visible !== false,
    heroStats: {
      nominations: hero?.show_stat_nominations !== false,
      votes: hero?.show_stat_votes !== false,
      questions: hero?.show_stat_questions === true,
      fans: hero?.show_stat_fans === true,
    },
    heroTopicsCard: hero?.show_topics_questions === true,
    heroFansCard: hero?.show_top_fans === true,
    activityFeedSpeed: hero?.activity_feed_speed ?? DEFAULT_ACTIVITY_FEED_SPEED,
    pledgingUi: isPledgingUiHost(DEPLOYMENT_HOSTNAME),

    canonicalHref,
    canonicalUrl: `${SITE_URL}${canonicalHref}`,
    pagePath,
    searchParams: DEFAULT_URL_STATE,
    origin: SITE_URL,
    nominateHref: nominateFlowHref({ entry: "nominate", podcast: podcast.slug, returnTo: pagePath }),
  };
}

/**
 * The page model for a slug, from the cached gate only, or null for a 404. Every region calls it
 * with the slug it awaited inside its own boundary; `cache()` builds it once per request. The page's
 * whole read wave starts first (`startPageReads`, by the slug), so no read waits for the gate.
 */
export const loadPodcastPageModel = cache(async (slug: string): Promise<PodcastPageModel | null> => {
  startPageReads(slug);
  const podcast = await loadPodcast(slug);
  if (!podcast) return null;
  return buildPodcastPageModel({ podcast, routeSlug: slug });
});
