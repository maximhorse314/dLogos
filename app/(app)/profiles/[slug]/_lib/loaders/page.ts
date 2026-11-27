import { cache } from "react";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { callService } from "@/lib/services/callService";
import { PROFILE_PAGE_LIMITS as L } from "@/lib/profile/pageLimits";
import { sql } from "drizzle-orm";
import {
  getProfilePageContent,
  getProfilePageLive,
  getProfilePageViewer,
  getSpeakerBoard,
  getSpeakerMoney,
  type ProfileMoney,
  type ProfilePageContent,
  type ProfilePageLive,
  type ProfilePageViewer,
} from "@/services/profiles/page";
import { profileRefWhen, rendersView, speakerSectionShown, type ProfileViewScope } from "@/services/profiles/layout";
import type { NominationList } from "@/services/nominations";
import type { ResolvedPage } from "@/services/shareCards/types";
import { readPlay, type Play } from "@/services/spin";
import { pagePlayOf } from "@/app/_shared/sections/play/load";
import type { SpinScopeData } from "@/lib/spin/scopeLogic";
import type { SwipeDeckData } from "@/lib/swipe/types";
import { buildNominationBoostTotals, buildNominationPledgeTotals } from "@/lib/pledging/nominationTotals";
import { EMPTY_SPEAKER_STATS, emptySpeakerNominations, speakerPledgeSummary, toSpeakerBoard, toSpeakerStats, type SpeakerNominationsData, type SpeakerStats } from "../speakerBoard";
import type { VoicesPage } from "@/services/media";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { degradeTo, timedQuery } from "../timing";
import { offerFromInput } from "@/lib/nominate/journeyPledge";
import { inWave2 } from "@/app/_shared/lib/waves";

/**
 * THE PAGE'S CONTENT, LIVE AND VIEWER STATEMENTS (`services/profiles`, one statement each, keyed by the
 * slug: docs/routes/profile.md, "The bundle map"). Each is `cache()`d on the normalized slug, so the
 * page's waves (`firstWave.ts`) and every region that reads a part share one promise. All but the viewer's
 * start in the second wave, once the entity statement has settled (`inWave2`).
 */

const EMPTY_FEED = { rows: [], total: 0, full: false };
const EMPTY_VOICES_PAGE: VoicesPage = { media: { rows: [], total: 0 }, links: { rows: [], total: 0 } };

/** The content statement as the page keeps it: the lists, and the year it was read in (a cached
 *  render cannot read the clock: the rows' dates). */
export interface ProfileContent extends ProfilePageContent {
  year: number;
}

export const EMPTY_CONTENT: ProfileContent = {
  speaker: { activity: EMPTY_FEED, campaigns: [], topFans: { fans: [], total: 0 }, voices: EMPTY_VOICES_PAGE, appearances: [] },
  fan: { podcasts: [], speakers: [], nominations: [], activity: EMPTY_FEED, episodes: { favorites: [], ratings: [], notes: [] } },
  year: 0,
};

/**
 * Every list below the hero (content tier) for the view the request renders: `view` is a `?v=`'s, or
 * null for the default (the statement decides it, so it never waits for the gate's answer). Always
 * pass it, null included: `cache()` keys on the arguments as passed. A failed read is held seconds and
 * each part renders empty.
 */
export const loadProfileContent = cache(
  (slug: string, view: ProfileViewScope): Promise<ProfileContent> =>
    inWave2(() => contentCached(slug, view))
      .then((value) => value ?? EMPTY_CONTENT)
      .catch(degradeTo("content", EMPTY_CONTENT, { slug })),
);

async function contentCached(slug: string, view: ProfileViewScope): Promise<ProfileContent | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "content",
    async () => {
      const year = new Date().getFullYear();
      const limits = { activity: L.activity, topFans: L.topFans, voices: L.voices, favorites: L.favorites, nominationFavorites: L.nominationFavorites, episodeShelf: L.episodeShelf, appearances: L.appearances };
      const { data } = await timedQuery("content", callService(getProfilePageContent, { slug, view, limits }), { slug });
      return { ...data, year };
    },
    { page: "profile", slug },
  );
}

export const EMPTY_LIVE: ProfilePageLive = { stats: { activeNominations: 0, totalSignatures: 0, fanCount: 0 }, voteCounts: { votes: 0, nominees: 0 } };

/** The counts (live: per request, never cached): the speaker's stats line, the fan's vote totals. A failed read is zeros. */
export const loadProfileLive = cache(async (slug: string): Promise<ProfilePageLive> => {
  await connection();
  return inWave2(() => timedQuery("live", callService(getProfilePageLive, { slug }), { slug }))
    .then((r) => r.data)
    .catch(degradeTo("live", EMPTY_LIVE, { slug }));
});

const NO_VIEWER: ProfilePageViewer = { favorited: false, voted: [] };

/**
 * The verified viewer's own state on this person (viewer: per request): their star and the shows they
 * voted on. The ids come from the signed identity cookie (the page's viewer holes), never the request.
 */
export const loadProfileViewer = cache(async (slug: string, profileId: string | null, email: string | null): Promise<ProfilePageViewer> => {
  if (!profileId && !email) return NO_VIEWER;
  await connection();
  return timedQuery("viewer", callService(getProfilePageViewer, { slug, viewer: { profileId, email } }), { slug })
    .then((r) => r.data)
    .catch(degradeTo("viewer", NO_VIEWER, { slug }));
});

/** The board's ranking (the board statement) as the page keeps it: no money. */
export interface ProfileRanking {
  profileId: string;
  list: NominationList;
  stats: SpeakerStats;
  /** The og:image chain's page facts (null for a fan). */
  og: ResolvedPage | null;
  /** Each row's pledge offer by the show's id (its Vote's step), read in the board statement. */
  offers: Record<string, boolean>;
}

const EMPTY_LIST: NominationList = { rows: [], total: 0 };
const emptyRanking = (): ProfileRanking => ({ profileId: "", list: EMPTY_LIST, stats: EMPTY_SPEAKER_STATS, og: null, offers: {} });

/**
 * "Where Fans Want X Next"'s first `count` rows (content tier, `services/profiles` `getSpeakerBoard`, one
 * statement by the slug; cumulative, like the Pages "Load More"; a swap reads a longer first page), the
 * totals as old as the board and the og chain's page facts: the podium, the board, the head. A failed read
 * is held seconds and renders the empty board.
 */
export const loadSpeakerRanking = cache(
  (slug: string, count: number): Promise<ProfileRanking> =>
    inWave2(() => rankingCached(slug, count))
      .then((value) => value ?? emptyRanking())
      .catch(degradeTo<ProfileRanking>("board", emptyRanking(), { slug })),
);

async function rankingCached(slug: string, count: number): Promise<ProfileRanking | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "board",
    async () => {
      const { data } = await timedQuery("board", callService(getSpeakerBoard, { slug, limit: count, signatures: L.boardSignatures }), { slug });
      const offers = Object.fromEntries(Object.entries(data.offers).map(([podcastId, input]) => [podcastId, offerFromInput(input)]));
      return { profileId: data.profileId ?? "", list: data.list, stats: toSpeakerStats(data.stats), og: data.og, offers };
    },
    { page: "profile", slug },
  );
}

const NO_MONEY: ProfileMoney = { profileId: null, pledges: [], boosts: [], hidden: [] };

/** The person's money on every show and their hidden pairs (content tier, `getSpeakerMoney`, its own
 *  statement): the rows' badges and the pledge line. A failed read is held seconds and shows none. */
export const loadSpeakerMoney = cache(
  (slug: string): Promise<ProfileMoney> =>
    inWave2(() => moneyCached(slug))
      .then((value) => value ?? NO_MONEY)
      .catch(degradeTo("money", NO_MONEY, { slug })),
);

async function moneyCached(slug: string): Promise<ProfileMoney | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("money", async () => (await timedQuery("money", callService(getSpeakerMoney, { slug }), { slug })).data, { page: "profile", slug });
}

const moneyTotals = (money: ProfileMoney) => ({ pledges: buildNominationPledgeTotals(money.pledges), boosts: buildNominationBoostTotals(money.boosts) });
const NO_TOTALS = moneyTotals(NO_MONEY);

/** The board as the page renders it: its first `count` rows, and the person's totals as old as the board (the head's). */
export interface ProfileBoardData {
  board: SpeakerNominationsData;
  stats: SpeakerStats;
}

/** The ranking without its money (the podium, JSON-LD, the head): it waits for the board statement alone. */
export const loadSpeakerRankedBoard = cache(async (slug: string, count: number): Promise<ProfileBoardData> => {
  const ranking = await loadSpeakerRanking(slug, count);
  return { board: toSpeakerBoard(ranking.list, NO_TOTALS, ranking.profileId, count, []), stats: ranking.stats };
});

/** The board with its money (the board section, the content fit): both statements. */
export const loadSpeakerBoard = cache(async (slug: string, count: number): Promise<ProfileBoardData> => {
  const [ranking, money] = await Promise.all([loadSpeakerRanking(slug, count), loadSpeakerMoney(slug)]);
  return {
    board: toSpeakerBoard(ranking.list, moneyTotals(money), ranking.profileId, count, money.hidden.map((h) => h.podcastId)),
    stats: ranking.stats,
  };
});

/** The hero's pledge line: everything pledged behind the person on a show not hidden (the money statement alone). */
export const loadSpeakerPledgeSummary = cache(async (slug: string) => {
  const money = await loadSpeakerMoney(slug);
  return speakerPledgeSummary(moneyTotals(money).pledges, money.hidden.map((h) => h.podcastId));
});

/** The person's Spin pool and Swipe deck, hidden pairs out (`pagePlayOf`); null each when the read failed. */
export interface ProfilePlay {
  spin: SpinScopeData | null;
  swipe: SwipeDeckData | null;
}

const NO_PLAY: ProfilePlay = { spin: null, swipe: null };

/**
 * The speaker's Spin and Swipe (content tier, `services/spin` `readPlay`, one statement keyed by the
 * slug): the sections' own reads, started in the second wave (once the entity statement has settled). A failed read is held seconds and each
 * machine renders its failed state.
 */
export const loadProfilePlay = cache(
  (slug: string, view: ProfileViewScope): Promise<ProfilePlay> =>
    inWave2(() => playCached(slug, view))
      .then((value) => value ?? NO_PLAY)
      .catch(degradeTo("play", NO_PLAY, { slug })),
);

/** Read only for the speaker view with Spin or Swipe shown: the person's id is NULL otherwise, so the pools find nothing. */
const readProfilePlay = (db: Parameters<typeof readPlay>[0], { slug, view }: { slug: string; view: ProfileViewScope }): Promise<Play> => {
  const shown = sql<boolean>`${rendersView(slug, view, "speaker")} and (${speakerSectionShown(slug, "spin")} or ${speakerSectionShown(slug, "swipe")})`;
  return readPlay(db, { profileId: profileRefWhen(slug, shown) }, { spin: true, swipe: true, hidden: true });
};

async function playCached(slug: string, view: ProfileViewScope): Promise<ProfilePlay | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("play", async () => pagePlayOf((await timedQuery("play", callService(readProfilePlay, { slug, view }), { slug })).data), { page: "profile", slug });
}

