/**
 * THE FACT BUILDERS: one per registry entry, turning a page's facts (and, for a
 * fan entry, the fan's) into the data its template draws.
 *
 * The server generator (`services/shareCards`) and every browser preview build
 * through `buildShareImage`, so a stored image and its preview cannot disagree.
 * `BUILD` is typed over every `ShareImageKey`: an entry without a builder does
 * not compile, and a test pins that each builds its entry's own template.
 *
 * Pure: no canvas, no fetch, no React. A fact the caller does not have is left
 * out (or null) and the template's availability rule withholds what it cannot
 * state honestly; nothing here invents a figure.
 */

import { formatCents } from "@/lib/pledging/shared";
import { LIVE_MOMENTUM_WINDOW_DAYS } from "./config";
import { SHARE_IMAGES, type ShareImageKey } from "./registry";
import type {
  CandidateData,
  CatalystCardData,
  EpisodeMomentData,
  FanMark,
  NominationCardData,
  NominationCatalystData,
  NominationPair,
  NominationPledgeBackerData,
  NominationPledgeData,
  NominationQuestionData,
  PledgeBeneficiary,
  PodcastCardData,
  PollCardData,
  QuoteVoice,
  ShowMark,
  SpeakerCardData,
  SpeakerMomentumData,
} from "./shared/types";

/** A nomination page's facts. Only `card` is required; a missing fact withholds the families that state it. */
export interface NominationFacts {
  /** The pair, its real vote count, its recent public voters, and the page's CTA (the printed link). */
  card: NominationCardData;
  /** The admin's heading override; the default tone draws it. */
  customTitle?: string | null;
  quotes?: QuoteVoice[];
  question?: Pick<NominationQuestionData, "question" | "asker" | "wantCount">;
  catalyst?: Pick<NominationCatalystData, "catalyst" | "descriptor">;
  /** One catalyst's own card (`?t=ck-<their profile slug>`), read from their catalyst row. */
  catalystCard?: Omit<CatalystCardData, "guest" | "podcast" | "cta">;
  confirmedOn?: string | null;
  episode?: { episodeTitle: string | null; thumbnailUrl: string | null };
  video?: { thumbnailUrl: string | null; fan: FanMark | null };
  priorShows?: ShowMark[];
  pledge?: Omit<NominationPledgeData, "guest" | "podcast" | "cta">;
  pledgeBacker?: Omit<NominationPledgeBackerData, "guest" | "podcast" | "cta">;
  /** Spin's pitch for the pairing (headline + one line), or the composer's words. */
  pitch?: { headline: string; body: string | null } | null;
}

/** One fan's own facts, read by their invite code. Every field a committed fact or null. */
export interface NominationFanFacts {
  /** The fan as publicly listed (name and photo), or null for a private signer: no name, no stand-in. */
  fan: FanMark | null;
  /** The fan's own comment on their vote. */
  comment: string | null;
  /** The fan's signature number on the board. */
  voterNumber: number | null;
  /** The fan's confirmed pledge on this nomination. */
  pledge: { amountCents: number | null; beneficiary: PledgeBeneficiary | null } | null;
  /** The fan's confirmed boost total on this nomination, in cents. */
  boostAmountCents: number | null;
}

export interface PodcastFacts {
  card: PodcastCardData;
}

export interface SpeakerFacts {
  card: SpeakerCardData;
  momentum?: SpeakerMomentumData;
}

export interface EpisodeFacts {
  moment: EpisodeMomentData;
}

export interface PollFacts {
  card: PollCardData;
}

export interface ShareFactsByPage {
  nomination: NominationFacts;
  podcast: PodcastFacts;
  speaker: SpeakerFacts;
  episode: EpisodeFacts;
  poll: PollFacts;
}

/** The facts an entry is built from: its page's. */
export type ShareFactsFor<K extends ShareImageKey> = ShareFactsByPage[(typeof SHARE_IMAGES)[K]["page"]];

type PageBuilder<P extends keyof ShareFactsByPage> = (facts: ShareFactsByPage[P], fan: NominationFanFacts | null) => CandidateData;
type Builder<K extends ShareImageKey> = PageBuilder<(typeof SHARE_IMAGES)[K]["page"]>;

const pairOf = (f: NominationFacts): NominationPair => ({ guest: f.card.guest, podcast: f.card.podcast, cta: f.card.cta });
const realCents = (c: number | null | undefined) => (typeof c === "number" && Number.isFinite(c) && c > 0 ? c : null);

const tone =
  (t: NominationCardData["tone"]): PageBuilder<"nomination"> =>
  (f) => ({ kind: "nomination-default", data: { ...f.card, tone: t, customTitle: t === "default" ? (f.customTitle ?? null) : null } });

const counted =
  <T extends "nomination-milestone" | "nomination-voters" | "nomination-next-rung" | "nomination-to-the-host" | "nomination-first-movers" | "nomination-rally-poster">(
    kind: T,
  ): PageBuilder<"nomination"> =>
  (f) => ({ kind, data: f.card }) as CandidateData;

const NO_CATALYST_CARD: Omit<CatalystCardData, "guest" | "podcast" | "cta"> = { catalyst: null, number: "", quote: null, stats: [], pageLabel: "" };

const EMPTY_PLEDGE: Omit<NominationPledgeData, "guest" | "podcast" | "cta"> = {
  totalAmountCents: null,
  backerCount: null,
  backers: [],
  privateBackerCount: null,
  beneficiary: null,
};

const pledgeCard =
  (kind: "nomination-pledge-cause" | "nomination-pledge-figure" | "nomination-pledge-pair", showAmount: boolean): PageBuilder<"nomination"> =>
  (f, fan) => ({
    kind,
    data: {
      ...pairOf(f),
      amountCents: showAmount ? realCents(fan?.pledge?.amountCents) : null,
      backer: fan?.fan ?? null,
      beneficiary: fan?.pledge?.beneficiary ?? null,
    },
  });

const boost =
  (showAmount: boolean): PageBuilder<"nomination"> =>
  (f, fan) => {
    const cents = showAmount ? realCents(fan?.boostAmountCents) : null;
    return {
      kind: "nomination-boost",
      data: { ...pairOf(f), amountLabel: cents === null ? null : formatCents(cents), backerName: fan?.fan?.name ?? null },
    };
  };

const podcastFamily =
  (kind: "podcast-default" | "podcast-leaderboard" | "podcast-board" | "podcast-wall" | "podcast-duel" | "podcast-crowd" | "podcast-podium"): PageBuilder<"podcast"> =>
  (f) => ({ kind, data: f.card }) as CandidateData;

const speakerFamily =
  (kind: "speaker-default" | "speaker-tally" | "speaker-tally-centred" | "speaker-rooms" | "speaker-duel" | "speaker-crowd" | "speaker-plinth"): PageBuilder<"speaker"> =>
  (f) => ({ kind, data: f.card }) as CandidateData;

export const BUILD: { [K in ShareImageKey]: Builder<K> } = {
  "nomination.default": tone("default"),
  "nomination.casual": tone("casual"),
  "nomination.thoughtful": tone("thoughtful"),
  "nomination.rally": tone("rally"),
  "nomination.hype": tone("hype"),
  "nomination.invitation": (f) => ({ kind: "nomination-invitation", data: pairOf(f) }),
  "nomination.milestone": counted("nomination-milestone"),
  "nomination.rally-poster": counted("nomination-rally-poster"),
  "nomination.to-the-host": counted("nomination-to-the-host"),
  "nomination.first-movers": counted("nomination-first-movers"),
  "nomination.next-rung": counted("nomination-next-rung"),
  "nomination.comment": (f, fan) => ({
    kind: "nomination-voices",
    data: {
      ...pairOf(f),
      quotes: fan?.comment?.trim() ? [{ text: fan.comment.trim(), name: fan.fan?.name ?? "A fan", imageUrl: fan.fan?.imageUrl ?? null, slug: fan.fan?.slug, role: "fan" }] : [],
    },
  }),
  "nomination.voter": (f, fan) => ({ kind: "nomination-voter", data: { ...pairOf(f), voterNumber: fan?.voterNumber ?? null } }),
  "nomination.pledge-cause": pledgeCard("nomination-pledge-cause", true),
  "nomination.pledge-cause-quiet": pledgeCard("nomination-pledge-cause", false),
  "nomination.pledge-figure": pledgeCard("nomination-pledge-figure", true),
  "nomination.pledge-pair": pledgeCard("nomination-pledge-pair", true),
  "nomination.boost": boost(true),
  "nomination.boost-quiet": boost(false),
  "nomination.pitch": (f) => ({ kind: "nomination-generic", data: { ...pairOf(f), headline: f.pitch?.headline ?? "", body: f.pitch?.body ?? null } }),
  "nomination.voices": (f) => ({ kind: "nomination-voices", data: { ...pairOf(f), quotes: f.quotes ?? [] } }),
  "nomination.question": (f) => ({
    kind: "nomination-question",
    data: { ...pairOf(f), ...(f.question ?? { question: null, asker: null, wantCount: null }) },
  }),
  "nomination.catalyst": (f) => ({ kind: "nomination-catalyst", data: { ...pairOf(f), ...(f.catalyst ?? { catalyst: null, descriptor: null }) } }),
  "nomination.catalyst-card": (f) => ({ kind: "nomination-catalyst-card", data: { ...pairOf(f), ...(f.catalystCard ?? NO_CATALYST_CARD) } }),
  "nomination.confirmed": (f) => ({ kind: "nomination-confirmed", data: { ...pairOf(f), confirmedOn: f.confirmedOn ?? null } }),
  "nomination.episode-live": (f) => ({
    kind: "nomination-episode-live",
    data: { ...pairOf(f), ...(f.episode ?? { episodeTitle: null, thumbnailUrl: null }) },
  }),
  "nomination.video": (f) => ({ kind: "nomination-video", data: { ...pairOf(f), ...(f.video ?? { thumbnailUrl: null, fan: null }) } }),
  "nomination.journey": (f) => ({ kind: "nomination-journey", data: { ...pairOf(f), priorShows: f.priorShows ?? [] } }),
  "nomination.voters": counted("nomination-voters"),
  "nomination.pledge-pot": (f) => ({ kind: "nomination-pledge-pot", data: { ...pairOf(f), ...(f.pledge ?? EMPTY_PLEDGE) } }),
  "nomination.pledge-milestone": (f) => ({ kind: "nomination-pledge-milestone", data: { ...pairOf(f), ...(f.pledge ?? EMPTY_PLEDGE) } }),
  "nomination.pledge-backers": (f) => ({ kind: "nomination-pledge-backers", data: { ...pairOf(f), ...(f.pledge ?? EMPTY_PLEDGE) } }),
  "nomination.pledge-backer": (f) => ({
    kind: "nomination-pledge-backer",
    data: { ...pairOf(f), ...(f.pledgeBacker ?? { amountLabel: null, backerName: null }) },
  }),
  "nomination.pledge-founding": (f) => ({
    kind: "nomination-pledge-founding",
    data: { ...pairOf(f), backerCount: f.pledge?.backerCount ?? null, beneficiary: f.pledge?.beneficiary ?? null },
  }),
  "podcast.default": podcastFamily("podcast-default"),
  "podcast.leaderboard": podcastFamily("podcast-leaderboard"),
  "podcast.board": podcastFamily("podcast-board"),
  "podcast.wall": podcastFamily("podcast-wall"),
  "podcast.duel": podcastFamily("podcast-duel"),
  "podcast.crowd": podcastFamily("podcast-crowd"),
  "podcast.podium": podcastFamily("podcast-podium"),
  "speaker.default": speakerFamily("speaker-default"),
  "speaker.momentum": (f) => ({
    kind: "speaker-momentum",
    data: f.momentum ?? {
      speaker: f.card.speaker,
      windowDays: LIVE_MOMENTUM_WINDOW_DAYS,
      votesInWindow: null,
      votesTotal: f.card.votesTotal,
      showsCount: f.card.showsCount,
      topShowsInWindow: [],
      cta: f.card.cta,
    },
  }),
  "speaker.tally": speakerFamily("speaker-tally"),
  "speaker.tally-centred": speakerFamily("speaker-tally-centred"),
  "speaker.rooms": speakerFamily("speaker-rooms"),
  "speaker.duel": speakerFamily("speaker-duel"),
  "speaker.crowd": speakerFamily("speaker-crowd"),
  "speaker.plinth": speakerFamily("speaker-plinth"),
  "episode.moment": (f) => ({ kind: "episode-moment", data: f.moment }),
  "poll.default": (f) => ({ kind: "poll-default", data: f.card }),
};

/** The data one registry entry draws, from its page's facts (and the fan's, for a fan entry). */
export function buildShareImage<K extends ShareImageKey>(image: K, facts: ShareFactsFor<K>, fan: NominationFanFacts | null = null): CandidateData {
  return (BUILD[image] as unknown as (f: ShareFactsFor<K>, fan: NominationFanFacts | null) => CandidateData)(facts, fan);
}

/** The template an entry draws (what `buildShareImage(image, …).kind` always is). */
export function templateOf(image: ShareImageKey) {
  return SHARE_IMAGES[image].template;
}
