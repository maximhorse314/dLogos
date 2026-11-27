import { eq, sql, type SQL } from "drizzle-orm";
import { nominationSignatures as ns, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { jsonOne, jsonRows, runBundle } from "@/db/bundle";
import { speakerActivityColumns, fanActivityColumns, toFeedPage } from "@/services/discovery/feeds";
import type { ActivityRow } from "@/services/discovery/types";
import { speakerCampaignsQuery, toSpeakerCampaign } from "@/services/campaigns";
import type { SpeakerCampaign } from "@/interfaces/campaign";
import { speakerStatsQuery, speakerTopFansQuery, toSpeakerStats, toSpeakerTopFan } from "@/services/nominations/speaker";
import { nominationListColumns, toNominationList } from "@/services/nominations/lists";
import { hiddenPairsQuery, notHidden, toHiddenPair } from "@/services/nominations/hidden";
import type { HiddenPair, NominationList } from "@/services/nominations/types";
import { nominationPledgeTotalsQuery, toNominationPledgeTotalsRow, type NominationPledgeTotalsRow } from "@/services/pledges/public";
import { pledgeOfferPairColumn, pledgeOfferSharedColumn, toPledgeOfferInput, type PledgeOfferInput } from "@/services/pledges/beneficiaryReads";
import { paidBoostRowsQuery, toNominationBoostRow, type NominationBoostRow } from "@/services/boosts/reads";
import type { SpeakerStats, SpeakerTopFan } from "@/services/nominations/types";
import { toVoicesPage, voicesPageColumns, type VoicesPage, type VoicesRaw } from "@/services/media/embedded";
import { favoritePodcastsQuery, toFavoritePodcast } from "@/services/favorites/podcasts";
import { speakerFavoritesQuery, toSpeakerFavorite } from "@/services/favorites/speakers";
import { nominationFavoritesQuery, toNominationFavorite } from "@/services/favorites/nominations";
import type { FavoritePodcast, NominationFavorite, SpeakerFavorite } from "@/services/favorites/types";
import { savedEpisodesQuery, toWatchlistItem } from "@/services/episodes/saves";
import { profileCommentsQuery, profileRatingsQuery, toProfileEpisodeComment, toProfileEpisodeRating } from "@/services/episodes/activity";
import type { ProfileEpisodeActivity } from "@/services/episodes/types";
import { hostedPodcastsQuery, toHostedPodcasts } from "@/services/podcasts/hosts";
import type { HostedPodcast } from "@/services/podcasts/types";
import { speakerFactsColumns, toSpeakerPage, type SpeakerFactsRaw } from "@/services/shareCards/resolve";
import type { ResolvedPage } from "@/services/shareCards/types";
import { favoriteQuery } from "@/services/favorites/core";
import { SPEAKER_FAVORITE } from "@/services/favorites/speakers";
import { votedPodcastsQuery } from "@/services/votes/viewer";
import type { ViewerKey } from "@/services/votes/types";
import { fanVoteCountsQuery, toFanVoteCounts } from "./fanCounts";
import { profileGateQuery, toProfileGate } from "./gate";
import { profileAppearancesQuery, toProfileAppearance, type ProfileAppearance } from "@/services/podcastIndex/appearances";
import { profileRefWhen, rendersView, speakerSectionShown, type ProfileViewScope } from "./layout";
import type { FanVoteCounts, ProfileGate } from "./types";

/**
 * Imported as `@/services/profiles/page`, not through the `profiles` barrel: it composes many services
 * (one of which imports the barrel), and the proxy, which reads the barrel, must not load them.
 *
 * THE PROFILE PAGE'S READS, ONE STATEMENT PER REGION GROUP AND TIER (docs/routes/profile.md, "The bundle
 * map"; docs/playbooks/services.md §4). Every bundle takes the route's slug and resolves the profile's id
 * inside its own statement (`profileRef`), so none waits for another: the page starts them all in the
 * request's first wave. Each part is the owning service's builder, mapped by the mapper its runner uses,
 * so a part answers exactly what its runner answers (`profileBundles.pglite.ts`).
 *
 * The view (speaker or fan) and the speaker's section layout are the gate's to decide, and the gate is
 * in the same wave, so a bundle cannot know them: the content statement reads both views' lists (the
 * other view's parts are index lookups that find nothing or little) and every speaker section's first
 * page, hidden or not (docs/routes/profile.md, "Trade-offs").
 */

/** The profile's id, resolved by the statement that uses it (the unique slug index; an InitPlan run once). */
export const profileRef = (slug: string): SQL => sql`(select ${profiles.id} from ${profiles} where ${eq(profiles.slug, slug)})`;

export interface ProfilePageQuery {
  /** Normalized by the caller: decoded, trimmed, lowercase. */
  slug: string;
}

export interface ProfilePageEntity {
  /** `getProfileGate`'s answer: null is a 404. */
  gate: ProfileGate | null;
  /** `listHostedPodcasts`' answer: the "Hosts" line. */
  hosted: HostedPodcast[];
  /** The person has a nomination that is not hidden: the hero's podium and stats line show (the skeleton fit's first answer). */
  nominated: boolean;
}

/**
 * THE ENTITY STATEMENT (entity tier): what the hero renders and nothing else: the gate (the 404, the
 * view, the hero, the head's names), the shows the profile hosts (the hero's "Hosts" line, the skeleton
 * fit) and whether the person is nominated at all (an `exists` on the signatures' nominee index: the
 * hero's podium and stats line hold no box when not, from the first paint). The og:image chain's page
 * facts ride in the board statement, which the head awaits anyway.
 */
export async function getProfilePageEntity(db: Db, { slug }: ProfilePageQuery): Promise<ProfilePageEntity> {
  const row = (await runBundle(db, {
    gate: jsonOne(profileGateQuery(db, { slug })).as("gate"),
    hosted: jsonRows(hostedPodcastsQuery(db, { profileId: profileRef(slug) }), sql`s.n`).as("hosted"),
    nominated: sql<boolean>`exists (select 1 from ${ns} where ${ns.nomineeProfileId} = ${profileRef(slug)} and ${notHidden(ns.podcastId, ns.nomineeProfileId)})`.as("nominated"),
  })) as Record<string, unknown>;
  return {
    gate: row.gate ? toProfileGate(row.gate) : null,
    hosted: toHostedPodcasts((row.hosted as unknown[]) ?? []),
    nominated: Boolean(row.nominated),
  };
}

export interface ProfilePageContentQuery extends ProfilePageQuery {
  /** The view a `?v=` names, or null: the default view the profile's row decides (in the statement). */
  view?: ProfileViewScope;
  limits: {
    activity: number;
    topFans: number;
    voices: number;
    favorites: number;
    nominationFavorites: number;
    episodeShelf: number;
    appearances: number;
  };
}

/** A feed's first page as its runner (`listSpeakerActivity`, `listFanActivity`) answers it. */
export interface FeedFirstPage {
  rows: ActivityRow[];
  total: number;
  full: boolean;
}

export interface ProfilePageContent {
  speaker: {
    /** `listSpeakerActivity` page 1: the votes for them and the fans favoriting them (Kairon, Recent Activity, the welcome). */
    activity: FeedFirstPage;
    /** `listSpeakerCampaigns` (no voter): "What Fans Want X To Talk About". */
    campaigns: SpeakerCampaign[];
    /** `listSpeakerTopFans`: "Featured Fans". */
    topFans: { fans: SpeakerTopFan[]; total: number };
    /** `listVoicesPage` at `surface: "speaker"`, "All": "What People Are Saying". */
    voices: VoicesPage;
    /** `listProfileAppearances`: "Recent Appearances" (the podcast index). */
    appearances: ProfileAppearance[];
  };
  fan: {
    /** `listFavoritePodcasts`, `listSpeakerFavorites`, `listNominationFavorites`. */
    podcasts: FavoritePodcast[];
    speakers: SpeakerFavorite[];
    nominations: NominationFavorite[];
    /** `listFanActivity` page 1, before the unclaimed-profile rule (the loader applies it). */
    activity: FeedFirstPage;
    /** `getProfileEpisodeActivity`: hearted episodes, ratings, comments. */
    episodes: ProfileEpisodeActivity;
  };
}

/**
 * THE CONTENT STATEMENT (content tier): every list below the hero: the speaker's activity, campaigns,
 * Featured Fans, voices and Recent Appearances; the fan's favourites, activity and episode shelf. They land together below
 * the fold (a region reading one part awaits the statement). Only the rendered view's parts are read,
 * and of the speaker's only the sections their layout shows (`./layout`): each part is keyed by an id
 * that is NULL where it does not render, so it finds nothing (the activity feed is read for the welcome
 * too, so it follows the view alone).
 */
export async function getProfilePageContent(db: Db, { slug, view = null, limits }: ProfilePageContentQuery): Promise<ProfilePageContent> {
  const speaker = rendersView(slug, view, "speaker");
  const ref = profileRefWhen(slug, speaker);
  const shown = (id: Parameters<typeof speakerSectionShown>[1]) => sql<boolean>`${speaker} and ${speakerSectionShown(slug, id)}`;
  const fanRef = profileRefWhen(slug, rendersView(slug, view, "fan"));
  const voices = voicesPageColumns(db, { surface: "speaker", podcastId: null, nomineeProfileId: profileRefWhen(slug, shown("voices")), shown: limits.voices });
  if (!voices) throw new Error("[profile page] a speaker by their slug always scopes a voices list");
  const fans = speakerTopFansQuery(db, { nomineeProfileId: profileRefWhen(slug, shown("community")), limit: limits.topFans });
  const handle = sql`(select ${profiles.xHandle} from ${profiles} where ${eq(profiles.slug, slug)} and ${shown("topics")})`;
  const page = { page: 1, perPage: limits.activity };
  const row = (await runBundle(db, {
    ...speakerActivityColumns(db, "speaker_activity", { profileId: ref, ...page }),
    campaigns: jsonRows(speakerCampaignsQuery(db, { handle, voter: {} }), sql`s.n`).as("campaigns"),
    top_fans: jsonRows(fans.rows, sql`s.n`).as("top_fans"),
    top_fans_total: fans.total.as("top_fans_total"),
    voices: voices.merged.as("voices"),
    appearances: jsonRows(profileAppearancesQuery(db, { profileId: profileRefWhen(slug, shown("appearances")), limit: limits.appearances }), sql`s.n`).as("appearances"),
    fan_podcasts: jsonRows(favoritePodcastsQuery(db, { profileId: fanRef, limit: limits.favorites }), sql`s.n`).as("fan_podcasts"),
    fan_speakers: jsonRows(speakerFavoritesQuery(db, { profileId: fanRef, limit: limits.favorites }), sql`s.n`).as("fan_speakers"),
    fan_nominations: jsonRows(nominationFavoritesQuery(db, { profileId: fanRef, limit: limits.nominationFavorites }), sql`s.n`).as("fan_nominations"),
    ...fanActivityColumns(db, "fan_activity", { profileId: fanRef, ...page }),
    episode_favorites: jsonRows(savedEpisodesQuery(db, { profileId: fanRef, kind: "favorite", limit: limits.episodeShelf }), sql`s.n`).as("episode_favorites"),
    episode_ratings: jsonRows(profileRatingsQuery(db, { profileId: fanRef, limit: limits.episodeShelf }), sql`s.n`).as("episode_ratings"),
    episode_notes: jsonRows(profileCommentsQuery(db, { profileId: fanRef, limit: limits.episodeShelf }), sql`s.n`).as("episode_notes"),
  })) as Record<string, unknown>;
  const list = (key: string) => (row[key] as unknown[]) ?? [];
  return {
    speaker: {
      activity: toFeedPage(row, "speaker_activity", page),
      campaigns: list("campaigns").map(toSpeakerCampaign),
      topFans: { fans: list("top_fans").map(toSpeakerTopFan), total: Number(row.top_fans_total ?? 0) },
      voices: toVoicesPage(list("voices") as VoicesRaw[], null),
      appearances: list("appearances").map((r) => toProfileAppearance(r as Record<string, unknown>)),
    },
    fan: {
      podcasts: list("fan_podcasts").map((r) => toFavoritePodcast(r as Record<string, unknown>)),
      speakers: list("fan_speakers").map((r) => toSpeakerFavorite(r as Record<string, unknown>)),
      nominations: list("fan_nominations").map((r) => toNominationFavorite(r as Record<string, unknown>)),
      activity: toFeedPage(row, "fan_activity", page),
      episodes: {
        favorites: list("episode_favorites").map(toWatchlistItem),
        ratings: list("episode_ratings").map(toProfileEpisodeRating),
        notes: list("episode_notes").map(toProfileEpisodeComment),
      },
    },
  };
}

export interface ProfileBoardQuery extends ProfilePageQuery {
  /** The board's first rows (its "Load More" reads a longer first page). */
  limit: number;
  /** Newest public signatures named on each row. */
  signatures: number;
}

export interface ProfileBoard {
  /** The profile's id, from the statement (null: no profile has the slug). */
  profileId: string | null;
  /** `listSpeakerNominations`: the board's rows and the person's shows. */
  list: NominationList;
  /** `getSpeakerStats`, as old as the board: the head's totals. */
  stats: SpeakerStats;
  /** `resolvePage({ page: "speaker" })`'s answer: the og chain's page facts (null for a fan). */
  og: ResolvedPage | null;
  /** Each row's pledge offer's facts, by the show's id (its Vote links the step the flow opens). */
  offers: Record<string, PledgeOfferInput>;
}

/**
 * THE BOARD STATEMENT (content tier): "Where Fans Want X Next" (the ranked shows, each with its newest
 * public faces and its pledge offer), the person's totals as old as the board, and the og:image chain's page facts: what the
 * hero's podium, the board section and the head read (`generateMetadata`: the totals, the first five
 * shows, the og chain). The money is its own statement (`getSpeakerMoney`), so the podium lands with
 * the ranking.
 */
export async function getSpeakerBoard(db: Db, { slug, limit, signatures }: ProfileBoardQuery): Promise<ProfileBoard> {
  const ref = profileRef(slug);
  const row = (await runBundle(db, {
    profile_id: sql<string | null>`${ref}`.as("profile_id"),
    ...nominationListColumns(db, { nomineeProfileId: ref }, { limit, include: { signatures } }, (pair) => ({ offer: pledgeOfferPairColumn(db, pair).as("offer") })),
    offer_shared: pledgeOfferSharedColumn(db).as("offer_shared"),
    stats: jsonOne(speakerStatsQuery(db, { nomineeProfileId: ref })).as("stats"),
    ...speakerFactsColumns(db, slug),
  })) as Record<string, unknown>;
  return {
    profileId: (row.profile_id as string | null) ?? null,
    list: toNominationList(row as { list_rows: unknown; list_total: unknown }),
    stats: toSpeakerStats(row.stats as Record<string, unknown> | null),
    og: toSpeakerPage(row as unknown as SpeakerFactsRaw),
    offers: Object.fromEntries(
      ((row.list_rows as Array<{ podcastId: string; offer: unknown }> | null) ?? []).flatMap((r) => {
        const input = toPledgeOfferInput(row.offer_shared, r.offer);
        return input ? [[r.podcastId, input]] : [];
      }),
    ),
  };
}

export interface ProfileMoney {
  /** The profile's id, from the statement (null: no profile has the slug). */
  profileId: string | null;
  /** `listNominationPledgeTotals` and `listPaidBoostRows` over the person: every show's money, not the page's alone. */
  pledges: NominationPledgeTotalsRow[];
  boosts: NominationBoostRow[];
  /** `listHiddenPairs`, this person's: the pledge line leaves their shows out. */
  hidden: HiddenPair[];
}

/**
 * THE MONEY STATEMENT (content tier): the person's pledges and boosts on every show (the board rows'
 * badges, the hero's pledge line) and their hidden pairs (the pledge line leaves those shows out).
 */
export async function getSpeakerMoney(db: Db, { slug }: ProfilePageQuery): Promise<ProfileMoney> {
  const ref = profileRef(slug);
  const row = (await runBundle(db, {
    profile_id: sql<string | null>`${ref}`.as("profile_id"),
    pledges: jsonRows(nominationPledgeTotalsQuery(db, { nomineeProfileIds: [ref] })).as("pledges"),
    boosts: jsonRows(paidBoostRowsQuery(db, { nomineeProfileIds: [ref] })).as("boosts"),
    hidden: jsonRows(hiddenPairsQuery(db)).as("hidden"),
  })) as Record<string, unknown>;
  const profileId = (row.profile_id as string | null) ?? null;
  const rows = <T>(key: string) => ((row[key] as T[] | null) ?? []);
  return {
    profileId,
    pledges: rows<Parameters<typeof toNominationPledgeTotalsRow>[0]>("pledges").map(toNominationPledgeTotalsRow),
    boosts: rows<Parameters<typeof toNominationBoostRow>[0]>("boosts").map(toNominationBoostRow),
    hidden: rows<Parameters<typeof toHiddenPair>[0]>("hidden").map(toHiddenPair).filter((h) => h.nomineeProfileId === profileId),
  };
}

export interface ProfilePageLive {
  /** `getSpeakerStats`: the speaker hero's stats line. */
  stats: SpeakerStats;
  /** `getFanVoteCounts`: the fan hero's rail. */
  voteCounts: FanVoteCounts;
}

/**
 * THE LIVE STATEMENT (per request, never cached): the speaker's stats line and the fan's vote totals
 * (each hero reads its part; the other view's part is one index lookup).
 */
export async function getProfilePageLive(db: Db, { slug }: ProfilePageQuery): Promise<ProfilePageLive> {
  const ref = profileRef(slug);
  const row = (await runBundle(db, {
    stats: jsonOne(speakerStatsQuery(db, { nomineeProfileId: ref })).as("stats"),
    vote_counts: jsonOne(fanVoteCountsQuery(db, { profileId: ref })).as("vote_counts"),
  })) as Record<string, Record<string, unknown> | null>;
  return { stats: toSpeakerStats(row.stats), voteCounts: toFanVoteCounts(row.vote_counts) };
}

export interface ProfilePageViewer {
  /** `isSpeakerFavorite`: the viewer has starred this person (the nav and hero stars). */
  favorited: boolean;
  /** `listVotedPodcasts`: the shows on this person's board the viewer already voted on (each row's Vote). */
  voted: string[];
}

/**
 * THE VIEWER STATEMENT (per request, the verified viewer's own, never cached or shared): the viewer's
 * star on this person and the shows they voted on, by the page's slug. `viewer.profileId` comes from the
 * signed identity cookie, never the request.
 */
export async function getProfilePageViewer(db: Db, { slug, viewer }: ProfilePageQuery & { viewer: ViewerKey }): Promise<ProfilePageViewer> {
  const ref = profileRef(slug);
  const voted = votedPodcastsQuery(db, { viewer, nomineeProfileId: ref });
  const row = (await runBundle(db, {
    favorited: (viewer.profileId
      ? sql<boolean>`exists (${favoriteQuery(db, SPEAKER_FAVORITE, { profileId: viewer.profileId, target: { speakerProfileId: ref } })})`
      : sql<boolean>`false`
    ).as("favorited"),
    voted: (voted ? jsonRows(voted) : sql`'[]'::json`).as("voted"),
  })) as { favorited: boolean; voted: Array<{ podcastId: string }> };
  return { favorited: Boolean(row.favorited), voted: (row.voted ?? []).map((r) => r.podcastId) };
}

