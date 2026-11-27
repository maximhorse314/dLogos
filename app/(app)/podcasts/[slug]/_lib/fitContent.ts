import { mapNominationsToV3Nominees } from "@/lib/podcast/v3Mappers";
import { resolveDisplayTaxonomy } from "@/constants/taxonomyDisplay";
import { formatMs } from "@/lib/episodes/time";
import { formatCount } from "@/utils/utils";
import type { Episode } from "@/interfaces/episode";
import type { PodcastSectionCanonicalId } from "@/lib/podcast/sections";
import { EPISODES_PAGE_SIZE } from "./loaders/bundles";
import { featuredEpisodeData } from "./pageData";
import { nominationsSubtitle } from "./headings";
import type { PodcastPageModel } from "./pageModel";
import type { BoardFit, EpisodesFit, FitSectionId, PodcastFitContent, SpotlightEpisodeFit } from "./skeletonFit";

/**
 * What the content skeleton fit reads (`_lib/skeletonFit.ts` `contentFitVars`), from the cached reads
 * the sections render, shaped as they render it: the board's first page (`LeaderboardBody`), the
 * featured episodes (`FeaturedEpisodes`: `EpisodeHero` compact and `BreakdownGlance`), Latest Episodes'
 * first page (`EpisodesBody`). A section the layout hides or that renders nothing is left out.
 */
export async function podcastFitContent(model: PodcastPageModel, empty: readonly FitSectionId[]): Promise<PodcastFitContent> {
  // Rendered (the Featured Episode renders even where the layout hides it) and not empty.
  const shows = (id: PodcastSectionCanonicalId) => model.sections.some((s) => s.entry.id === id) && !empty.includes(id);
  const [board, spotlight, episodes, pledge] = await Promise.all([
    shows("nominations") ? boardFit(model) : null,
    shows("spotlight") ? spotlightFit(model) : null,
    shows("episodes") ? episodesFit(model) : null,
    model.data.pledgeSummary(),
  ]);
  return { empty, pledgeLine: !!pledge && pledge.totalAmountCents > 0, board, spotlight, episodes };
}

async function boardFit(model: PodcastPageModel): Promise<BoardFit> {
  const { rows, total } = await model.data.nominations();
  const nominees = mapNominationsToV3Nominees(rows, model.podcast.categories ?? []);
  return {
    subtitle: nominationsSubtitle(model),
    badges: nominees.map((n) => Number(model.pledgingUi && (n.pledgeTotalCents ?? 0) > 0) + Number((n.boostTotalCents ?? 0) > 0)),
    top3: nominees.filter((n) => n.rank >= 1 && n.rank <= 3).length >= 3,
    more: nominees.length < total,
  };
}

async function spotlightFit(model: PodcastPageModel): Promise<PodcastFitContent["spotlight"]> {
  const episodes = await model.data.featuredEpisodes();
  const picked = episodes.some((e) => e.is_featured_on_pod);
  return {
    subtitle: model.subtitleFor("spotlight") ?? (picked ? "The episode the host wants you to see" : "The show's latest episode"),
    episodes: await Promise.all(episodes.map((episode) => spotlightEpisode(model, episode))),
  };
}

async function spotlightEpisode(model: PodcastPageModel, episode: Episode): Promise<SpotlightEpisodeFit> {
  const data = featuredEpisodeData(model, episode);
  const [stats, rating, guest, breakdown] = await Promise.all([data.stats(), data.ratings(), data.campaignGuest(), data.breakdown()]);
  const values = [
    formatCount(stats.favorites),
    stats.watchlist > 0 ? formatCount(stats.watchlist) : null,
    rating.average !== null && rating.count > 0 ? String(rating.average) : null,
    stats.notes > 0 ? formatCount(stats.notes) : null,
  ].filter((v): v is string => v !== null);
  return {
    title: episode.title,
    stats: values,
    campaign: guest?.slug ? `Fan-funded · born from a campaign for ${guest.name} →` : null,
    chips: resolveDisplayTaxonomy(episode.categories, episode.tags).map((c) => c.label),
    audio: !!episode.audio_url,
    // Without its breakdown the glance renders nothing.
    glance: breakdown
      ? {
          chapters: breakdown.chapters.map((c) => ({ title: c.title, time: formatMs(c.start_ms) })),
          summary: episode.ai_summary || null,
          takeaway: breakdown.takeaways[0]?.text ?? null,
          claims: breakdown.claims.length > 0,
        }
      : { chapters: [], summary: null, takeaway: null, claims: false },
  };
}

async function episodesFit(model: PodcastPageModel): Promise<EpisodesFit> {
  const { episodes, hasMore } = await model.data.episodes();
  return {
    subtitle: model.subtitleFor("episodes") || null,
    shown: Math.min(episodes.length, EPISODES_PAGE_SIZE),
    more: episodes.length > EPISODES_PAGE_SIZE || hasMore,
  };
}
