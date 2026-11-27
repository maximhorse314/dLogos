import type { ProfileRow } from "./loaders";
import { loadProfileEntity, normalizeSlug } from "./loaders";
import { loadProfileContent, loadProfilePlay, loadSpeakerBoard, loadSpeakerPledgeSummary, loadSpeakerRankedBoard, loadSpeakerRanking } from "./loaders/page";
import type { ProfileViewScope } from "@/services/profiles/layout";
import { loadFanActivity, toEpisodeActivity, toFanPodcastFavorite, toFanSpeakerFavorite, type FanActivityPage } from "./loaders/fan";
import { toSpeakerTopFans } from "./speakerBoard";
import { toKolActivity, toUserActivity } from "@/lib/activity/rows";

/**
 * EVERY CACHED READ THE PAGE MAKES AFTER THE GATE, IN ONE PLACE.
 *
 * Each getter reads its part of one of the page's statements (`loaders/page.ts`: entity, board, money,
 * content, play), `cache()`d on the normalized slug (and `view`, a `?v=`'s or null for the default), so calling it again (another section, a swap body,
 * `generateMetadata`) returns the SAME in-flight promise, started in the request's first wave
 * (`firstWave.ts`). Sections read `model.data.<x>()`; nothing hands promises down through props. Every
 * read here is cached (entity or content tier); the live and viewer reads are `liveModel.ts`.
 */
export function createProfileData(p: ProfileRow, routeSlug: string, view: ProfileViewScope = null) {
  const slug = normalizeSlug(routeSlug);
  const content = () => loadProfileContent(slug, view);
  return {
    // ── Speaker view ──
    /** The board's first `count` rows with their money (cumulative "Load More"): the board section, the content fit. */
    board: async (count: number) => (await loadSpeakerBoard(slug, count)).board,
    /** The same rows without their money (the board statement alone): the podium, the JSON-LD's podcasts, the head. */
    ranking: async (count: number) => (await loadSpeakerRankedBoard(slug, count)).board,
    /** The person's totals as old as the board: the head's. The stats line reads them live. */
    statsCached: async (count: number) => (await loadSpeakerRanking(slug, count)).stats,
    /** The board rows' pledge offers by the show's id (their Vote's step), in the board statement. */
    boardOffers: async (count: number) => (await loadSpeakerRanking(slug, count)).offers,
    /** The og:image chain's page facts, in the board statement (null for a fan). */
    ogFacts: async (count: number) => (await loadSpeakerRanking(slug, count)).og,
    /** The hero's pledge line (the money statement alone); null when there is none. */
    pledgeSummary: () => loadSpeakerPledgeSummary(slug),
    topFans: async () => toSpeakerTopFans((await content()).speaker.topFans.fans),
    speakerActivity: async () => {
      const { speaker, year } = await content();
      return { feed: speaker.activity.rows.map(toKolActivity), year };
    },
    campaigns: async () => (await content()).speaker.campaigns,
    voices: async () => (await content()).speaker.voices,
    /** "Recent Appearances": the newest public appearances (the podcast index). */
    appearances: async () => (await content()).speaker.appearances,
    /** The shows the profile hosts: in the gate's own statement. */
    hostedPodcasts: async () => (await loadProfileEntity(slug))?.hosted ?? [],
    /** Nominated at all (a nomination that is not hidden): in the gate's own statement. */
    nominated: async () => (await loadProfileEntity(slug))?.nominated ?? true,
    play: () => loadProfilePlay(slug, view),

    // ── Fan view ──
    /** One page of the fan's activity (the tab's "Load more" appends one page at a time). An unclaimed profile has no feed. */
    fanActivity: async (page: number): Promise<FanActivityPage> => {
      if (page !== 1) return loadFanActivity(p.id, p.isRegistered, page, routeSlug);
      const { fan, year } = await content();
      if (!p.isRegistered) return { rows: [], total: 0, full: false, year };
      return { rows: fan.activity.rows.map(toUserActivity), total: fan.activity.total, full: fan.activity.full, year };
    },
    podcastFavorites: async () => (await content()).fan.podcasts.map(toFanPodcastFavorite),
    speakerFavorites: async () => (await content()).fan.speakers.map(toFanSpeakerFavorite),
    nominationFavorites: async () => (await content()).fan.nominations,
    episodeActivity: async () => toEpisodeActivity((await content()).fan.episodes),
  };
}

export type ProfileData = ReturnType<typeof createProfileData>;
