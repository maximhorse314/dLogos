/**
 * Canvas Share candidates — data the six candidate cards draw.
 *
 * Every count is `number | null`, never defaulted to 0: a count we were not
 * given is UNKNOWN and the card says less (the nominate rails' rule, j628).
 * Nothing here can invent a figure; the loaders in `./liveData.ts` (shared by
 * the admin hub gallery and the share-cards preview) fill these from real
 * endpoints or leave them null.
 */

import type { CandidateTheme, CtaAlign, CtaStyle } from "./palette";
import type { ShareToneId } from "@/lib/share-templates/types";

/**
 * The guest default card's five tone variants (gd / gc / gt / gr / gh): one
 * FAMILY, five sets of words. The alias keeps the value set single-sourced on
 * the storage codes' own union so a sixth tone cannot exist here without a
 * param code existing there.
 */
export type NominationTone = ShareToneId;

export type CandidateKind =
  | "nomination-default"
  | "nomination-milestone"
  | "nomination-voices"
  | "nomination-question"
  | "nomination-catalyst"
  | "nomination-generic"
  | "nomination-invitation"
  | "nomination-confirmed"
  | "nomination-episode-live"
  | "nomination-video"
  | "nomination-journey"
  | "nomination-voters"
  | "nomination-next-rung"
  | "nomination-to-the-host"
  | "nomination-first-movers"
  | "nomination-rally-poster"
  | "nomination-pledge-pot"
  | "nomination-pledge-milestone"
  | "nomination-pledge-backers"
  | "nomination-pledge-backer"
  | "nomination-pledge-founding"
  | "nomination-pledge-cause"
  | "nomination-pledge-figure"
  | "nomination-pledge-pair"
  | "podcast-default"
  | "podcast-leaderboard"
  | "podcast-board"
  | "podcast-wall"
  | "podcast-duel"
  | "podcast-crowd"
  | "podcast-podium"
  | "speaker-default"
  | "speaker-momentum"
  | "speaker-tally"
  | "speaker-tally-centred"
  | "speaker-rooms"
  | "speaker-duel"
  | "speaker-crowd"
  | "speaker-plinth"
  | "nomination-voter"
  | "nomination-boost"
  | "episode-moment"
  | "poll-default"
  | "nomination-catalyst-card";

/** Grouped by entity: every nomination family together, then podcast, then speaker. */
export const CANDIDATE_KINDS: readonly CandidateKind[] = [
  "nomination-default",
  "nomination-milestone",
  "nomination-voices",
  "nomination-question",
  "nomination-catalyst",
  "nomination-generic",
  "nomination-invitation",
  "nomination-confirmed",
  "nomination-episode-live",
  "nomination-video",
  "nomination-journey",
  "nomination-voters",
  "nomination-next-rung",
  "nomination-to-the-host",
  "nomination-first-movers",
  "nomination-rally-poster",
  "nomination-pledge-pot",
  "nomination-pledge-milestone",
  "nomination-pledge-backers",
  "nomination-pledge-backer",
  "nomination-pledge-founding",
  "nomination-pledge-cause",
  "nomination-pledge-figure",
  "nomination-pledge-pair",
  "podcast-default",
  "podcast-leaderboard",
  "podcast-board",
  "podcast-wall",
  "podcast-duel",
  "podcast-crowd",
  "podcast-podium",
  "speaker-default",
  "speaker-momentum",
  "speaker-tally",
  "speaker-tally-centred",
  "speaker-rooms",
  "speaker-duel",
  "speaker-crowd",
  "speaker-plinth",
  "nomination-voter",
  "nomination-boost",
  "episode-moment",
  "poll-default",
  "nomination-catalyst-card",
];

export type { CandidateTheme };
export type { CtaStyle };
export type { CtaAlign };
export { CTA_STYLES, CTA_ALIGNS } from "./palette";

/**
 * The admin-configurable CTA (style AND label). Absent or null, a family
 * renders its own default (the primary violet button with its current label);
 * `style: "none"` renders no button and reflows nothing else. The label is
 * free text (presets "Vote" / "Nominate" are just values), normalized by
 * `resolveCta` in copy.ts. Phase 3 persists this via ShareOverridesSchema
 * (ctaLabel + ctaStyle); the renderer only ever reads it from the data.
 */
export interface CardCta {
  label: string;
  /**
   * Absent keeps the family's own default style (`resolveCta`). Optional so a
   * CTA can carry only the printed link, or only a label, without recolouring
   * the family's default ("none" or "gold") into a primary button.
   */
  style?: CtaStyle;
  /**
   * Which end of the footer the button sits at. Ankit's ask, the same
   * optional/blank-clears shape as `style`: absent means the family's own
   * default, which is LEFT everywhere except the compositions designed on a
   * centre spine (the centred tally, the rally poster, the podium, the pledge
   * pot and the founding ask), which default to centre and can be overridden
   * back. The site label never moves.
   */
  align?: CtaAlign;
  /**
   * The link printed in the footer instead of `dlogos.xyz`: the entity's share
   * link, `dlogos.xyz/d/<alias>`. Drawn text on a JPEG, not a hyperlink. Wins
   * over `url`; `footerSiteLabel` falls back to `url`, then `SITE_LABEL`, when
   * it does not fit.
   */
  siteLabel?: string | null;
  /**
   * A URL PRINTED on the card in place of the `dlogos.xyz` footer signature
   * (the site-wide template config, `ctaConfig.ts`). Absent keeps `dlogos.xyz`.
   */
  url?: string;
}

/** Chrome every family's data may carry. */
interface CardChrome {
  cta?: CardCta | null;
}

/** A person: gold-ring circle. `imageUrl` is already resolved + proxied, or null. */
export interface PersonMark {
  name: string;
  imageUrl: string | null;
}

/** A show: violet plate. */
export interface ShowMark {
  name: string;
  imageUrl: string | null;
}

/** A fan who actually voted: teal hex. Initials render when there is no photo. */
export interface FanMark {
  name: string;
  imageUrl: string | null;
  /** Their profile slug, when known: a dead photo is logged under it. */
  slug?: string | null;
}

/** The nomination pair every nomination family binds. */
export interface NominationPair extends CardChrome {
  guest: PersonMark;
  podcast: ShowMark;
}

/**
 * One voice on the voices card. A FAN wears the teal hex; the HOST or the
 * GUEST (a reaction quote) wears the gold ring instead — teal is fans only.
 */
export interface QuoteVoice {
  text: string;
  name: string;
  imageUrl: string | null;
  /** Their profile slug, when known: a dead photo is logged under it. */
  slug?: string | null;
  role: "fan" | "host" | "guest";
}

/** Voices (merges quote / comments / reaction): 1 big quote or up to 3 stacked. */
export interface NominationVoicesData extends NominationPair {
  /** Real comments, best first. Empty = the family is not offered. */
  quotes: QuoteVoice[];
}

/** Top question: the most-upvoted question on the nomination. */
export interface NominationQuestionData extends NominationPair {
  question: string | null;
  /** Who asked, when known; no hex otherwise. */
  asker: FanMark | null;
  /** Real upvotes on the question, or null when unknown. */
  wantCount: number | null;
}

/** Catalyst: a public figure now backing the campaign. */
export interface NominationCatalystData extends NominationPair {
  catalyst: PersonMark | null;
  /** Their one-line descriptor (bio), drawn to at most two lines. */
  descriptor: string | null;
}

/** Generic: the composer's freeform card. Text renders verbatim (trimmed). */
export interface NominationGenericData extends NominationPair {
  headline: string;
  body: string | null;
}

/** Public invitation: the ask-card for a pairing, no counts. Always available. */
export type NominationInvitationData = NominationPair;

/** Confirmed: the episode fact, stated with its date. */
export interface NominationConfirmedData extends NominationPair {
  /** ISO date (yyyy-mm-dd) the episode was confirmed, or null = no fact, no card. */
  confirmedOn: string | null;
}

/** Episode live: a published episode. */
export interface NominationEpisodeData extends NominationPair {
  episodeTitle: string | null;
  /** Already proxied, or null (the plate then draws a placeholder field). */
  thumbnailUrl: string | null;
}

/** Fan video: an approved video pitch. */
export interface NominationVideoData extends NominationPair {
  thumbnailUrl: string | null;
  /** Who recorded it, when known. */
  fan: FanMark | null;
}

/** Journey ("every other chair"): shows the guest has already sat on. */
export interface NominationJourneyData extends NominationPair {
  /** Real prior appearances, in the order drawn. Fewer than 3 = not offered. */
  priorShows: ShowMark[];
}

export interface NominationCardData extends CardChrome {
  guest: PersonMark;
  podcast: ShowMark;
  /** Real signature count for this pair, or null when unknown. */
  votes: number | null;
  /** Which tone's headline the card speaks in. Absent = default. */
  tone?: NominationTone;
  /**
   * Admin-set heading override (the legacy `customTitle`): replaces the DEFAULT
   * tone's headline verbatim. A fan's tone keeps its own words — the tones are
   * the fan choosing words for their own post, not the admin's.
   */
  customTitle?: string | null;
  /** Real recent voters (public signatures), most recent first. Empty = draw none. */
  recentVoters?: FanMark[];
}

export interface PodcastCardData extends CardChrome {
  podcast: ShowMark;
  /** Distinct guests nominated on the show. */
  nominationsCount: number | null;
  /** Signatures across every nomination on the show. */
  votesTotal: number | null;
  /**
   * Ranked by votes, most first. The leaderboard draws up to 3; the WALL draws
   * up to 8, which is why the loader keeps more than the three it used to.
   */
  topGuests: Array<{ guest: PersonMark; votes: number }>;
  /**
   * Real public voters across the show's board, most recent first. Empty is
   * "none known", which is what withholds the crowd family — never padded.
   */
  recentVoters?: FanMark[];
}

/**
 * WHERE A SPEAKER STANDS ON ONE SHOW'S BOARD.
 *
 * A speaker page holds the speaker's own shows and counts; it does NOT hold the
 * boards those shows run, so this is a separate read and it is OPTIONAL
 * everywhere. Both fields exist because the plinth family's rank chip needs
 * both and neither implies the other: being the top guest says nothing about
 * how many guests there are, and a board size says nothing about who leads it.
 *
 * `isTopGuest` rather than a `rank` number, because a rank is what the loader
 * would have to INVENT. One request answers "is this speaker the first row of
 * the board sorted by votes"; working out that they are seventh would mean
 * paging the whole board, and no card in the set asks for that.
 */
export interface SpeakerBoardStanding {
  /** Is this speaker the board's leading guest by votes? */
  isTopGuest: boolean;
  /** Distinct guests nominated on that show, or null when it was not read. */
  guestCount: number | null;
}

export interface SpeakerCardData extends CardChrome {
  speaker: PersonMark;
  /** Shows fans want this speaker on (active nominations). */
  showsCount: number | null;
  /** Signatures across every show. */
  votesTotal: number | null;
  /**
   * Ranked by votes, most first. Draws up to 3.
   *
   * `board` is read for the TOP show only and is absent everywhere else; a
   * family that wants it must handle its absence rather than assume it.
   */
  topShows: Array<{ show: ShowMark; votes: number; board?: SpeakerBoardStanding | null }>;
  /**
   * Real public voters across every show, most recent first. Same rule as the
   * podcast card's: empty withholds the crowd family rather than padding it.
   */
  recentVoters?: FanMark[];
}

/**
 * The beneficiary a nomination's pledges are earmarked for.
 *
 * Both fields are already RESOLVED by the loader through `lib/pledging`'s own
 * helpers — `organizationDisplayName` for the name (the admin's retitling wins
 * over the legal name wherever a human reads it) and `organizationLogoUrl` for
 * the mark (the every.org Cloudinary URL upsized past its 24px default, then
 * proxied). A null logo draws `organizationInitials`, never another entity's
 * artwork.
 */
export interface PledgeBeneficiary {
  name: string;
  logoUrl: string | null;
}

/**
 * A nomination's public pledge position.
 *
 * `totalAmountCents` and `backerCount` are BOTH from `NominationPledgeTotal`,
 * and D7 is why they travel together: an amount without its count reads as one
 * whale. `totalsFor()` already drops any row that has one without the other, so
 * a loader either has the pair or has null, and the availability rule withholds
 * the whole family on null. There is no $0 pledge card.
 */
export interface NominationPledgeData extends NominationPair {
  totalAmountCents: number | null;
  backerCount: number | null;
  /** Backers who chose to be named, most recent first. Never padded. */
  backers: FanMark[];
  /** Backers who chose privacy: COUNTED in the line, never drawn as a mark. */
  privateBackerCount: number | null;
  beneficiary: PledgeBeneficiary | null;
}

/**
 * The founding ask: the section's empty state, which is its designed launch
 * state rather than a failure. Carries no figures at all, so there is nothing
 * on it that could be wrong; the availability rule retires it the moment a
 * pledge stands.
 */
export interface NominationPledgeFoundingData extends NominationPair {
  /** Present only so the rule can see that a position has been taken. */
  backerCount: number | null;
  beneficiary: PledgeBeneficiary | null;
}

/**
 * ONE backer's own card. The data is handed STRAIGHT to the shipped
 * `drawBackerCard` (`lib/canvas-share/draw-backer.ts`) rather than redrawn
 * here: that card, its palette, its verb and the absence of a charge qualifier
 * are already pinned by `backerCardQualifier.test.ts`, and a second
 * implementation of a legally reviewed money card is the last thing this
 * register should own. This family exists so the card is reachable from the
 * gallery under the nomination it belongs to.
 */
export interface NominationPledgeBackerData extends NominationPair {
  /** Already formatted ("$100"). Null omits the figure; there is no zero. */
  amountLabel: string | null;
  /** As listed publicly ("Sarah K."), or null when the backer chose privacy. */
  backerName: string | null;
}

/**
 * ONE FAN'S OWN PLEDGE, drawn three ways (the rally deck's pledge templates,
 * founder round 2026-10-07):
 *
 *   cause    the backer, the amount and the beneficiary, blue-bordered
 *   figure   "I pledged" over the amount as large as the card allows, then the cause
 *   pair     the amount with the speaker >> show pair, quiet type, room around it
 *
 * Every field is a COMMITTED FACT OR NULL, and each null means something: a null
 * `amountCents` is the fan choosing not to show the figure (the deck's "Include
 * pledge amount" control), a null `backer` is a fan who chose not to be named
 * (the card then draws no name and no photo, never a stand-in), a null
 * `beneficiary` is a nomination with no cause set. `availability.ts` decides
 * which of the three a given combination can honestly draw.
 */
/**
 * The three ways one fan's pledge is drawn, in deck order. ONE list for the
 * register's kinds, the deck's slides and the gallery's tiles, so a fourth
 * template cannot reach one surface and miss another.
 */
export const PLEDGE_CARD_TEMPLATES = ["cause", "figure", "pair"] as const;
export type PledgeCardTemplate = (typeof PLEDGE_CARD_TEMPLATES)[number];

/** The register kind a pledge template draws as. */
export function pledgeCardKind(template: PledgeCardTemplate): `nomination-pledge-${PledgeCardTemplate}` {
  return `nomination-pledge-${template}`;
}

export interface NominationPledgeCardData extends NominationPair {
  /** The confirmed pledge's total, or null when the fan chose not to show it. Never zero. */
  amountCents: number | null;
  /** As listed publicly, with their photo, or null when they chose privacy. */
  backer: FanMark | null;
  beneficiary: PledgeBeneficiary | null;
}

export interface SpeakerMomentumData extends CardChrome {
  speaker: PersonMark;
  /** The window the figures were measured over. Stated on the card. */
  windowDays: number;
  /** Signatures across every show inside the window, or null when unknown. */
  votesInWindow: number | null;
  /** All-time, for the footnote. */
  votesTotal: number | null;
  showsCount: number | null;
  /** Per-show windowed counts, ranked most first. Draws up to 3 as bars. */
  topShowsInWindow: Array<{ show: ShowMark; votes: number }>;
}

export type CandidateData =
  | { kind: "nomination-default"; data: NominationCardData }
  | { kind: "nomination-milestone"; data: NominationCardData }
  | { kind: "nomination-voices"; data: NominationVoicesData }
  | { kind: "nomination-question"; data: NominationQuestionData }
  | { kind: "nomination-catalyst"; data: NominationCatalystData }
  | { kind: "nomination-generic"; data: NominationGenericData }
  | { kind: "nomination-invitation"; data: NominationInvitationData }
  | { kind: "nomination-confirmed"; data: NominationConfirmedData }
  | { kind: "nomination-episode-live"; data: NominationEpisodeData }
  | { kind: "nomination-video"; data: NominationVideoData }
  | { kind: "nomination-journey"; data: NominationJourneyData }
  | { kind: "nomination-voters"; data: NominationCardData }
  | { kind: "nomination-next-rung"; data: NominationCardData }
  | { kind: "nomination-to-the-host"; data: NominationCardData }
  | { kind: "nomination-first-movers"; data: NominationCardData }
  | { kind: "nomination-rally-poster"; data: NominationCardData }
  | { kind: "nomination-pledge-pot"; data: NominationPledgeData }
  | { kind: "nomination-pledge-milestone"; data: NominationPledgeData }
  | { kind: "nomination-pledge-backers"; data: NominationPledgeData }
  | { kind: "nomination-pledge-backer"; data: NominationPledgeBackerData }
  | { kind: "nomination-pledge-founding"; data: NominationPledgeFoundingData }
  | { kind: "nomination-pledge-cause"; data: NominationPledgeCardData }
  | { kind: "nomination-pledge-figure"; data: NominationPledgeCardData }
  | { kind: "nomination-pledge-pair"; data: NominationPledgeCardData }
  | { kind: "podcast-default"; data: PodcastCardData }
  | { kind: "podcast-leaderboard"; data: PodcastCardData }
  | { kind: "podcast-board"; data: PodcastCardData }
  | { kind: "podcast-wall"; data: PodcastCardData }
  | { kind: "podcast-duel"; data: PodcastCardData }
  | { kind: "podcast-crowd"; data: PodcastCardData }
  | { kind: "podcast-podium"; data: PodcastCardData }
  | { kind: "speaker-default"; data: SpeakerCardData }
  | { kind: "speaker-momentum"; data: SpeakerMomentumData }
  | { kind: "speaker-tally"; data: SpeakerCardData }
  | { kind: "speaker-tally-centred"; data: SpeakerCardData }
  | { kind: "speaker-rooms"; data: SpeakerCardData }
  | { kind: "speaker-duel"; data: SpeakerCardData }
  | { kind: "speaker-crowd"; data: SpeakerCardData }
  | { kind: "speaker-plinth"; data: SpeakerCardData }
  | { kind: "nomination-voter"; data: NominationVoterData }
  | { kind: "nomination-boost"; data: NominationBoostData }
  | { kind: "episode-moment"; data: EpisodeMomentData }
  | { kind: "poll-default"; data: PollCardData }
  | { kind: "nomination-catalyst-card"; data: CatalystCardData };

/**
 * ONE FAN'S VOTE: "VOTER #N" over the pair (the ballot-box card, `nomination/draw-voter-card.ts`).
 * The ordinal is the fan's signature number, or null (the card is then withheld:
 * a guessed position is a false claim).
 */
export interface NominationVoterData extends NominationPair {
  voterNumber: number | null;
}

/**
 * ONE FAN'S BOOST, drawn by the backer card (`boost/draw-backer-card.ts`, kind "boost").
 * `amountLabel` null is the fan choosing not to show the figure; `backerName`
 * null is a fan who chose not to be named.
 */
export interface NominationBoostData extends NominationPair {
  amountLabel: string | null;
  backerName: string | null;
}

/** An episode moment: the episode, its show, its artwork and the second it starts at. */
export interface EpisodeMomentData extends CardChrome {
  episodeTitle: string;
  podcastName: string;
  /** Already resolved + proxied, or null (the card then draws without the art column). */
  artworkUrl: string | null;
  /** Whole seconds into the episode. */
  seconds: number;
}

/** A poll: its question, what it is about, its first options and its count. */
export interface PollCardData extends CardChrome {
  question: string;
  /** The subject's name ("Lex Fridman"), and for a nomination its show, or null. */
  subject: string | null;
  room: string | null;
  /** Up to three option labels, in order. */
  options: string[];
  /** Real votes, or null when unknown. */
  votes: number | null;
}

/** One figure in the catalyst card's stat row, already formatted ("1,284", "Sep 2"). */
export interface CatalystCardStat {
  value: string;
  label: string;
  tone?: "teal";
}

/**
 * ONE CATALYST'S CARD (`nomination/draw-catalyst-card.ts`, the og:image of their page `/c/<handle>`):
 * the foil-edged card the page shows, with the person, their own post, the pair and its live count.
 * Built on the server from their catalyst row (`lib/catalysts/cardData.ts`); a null `catalyst` is
 * no card.
 */
export interface CatalystCardData extends NominationPair {
  catalyst: { name: string; handle: string | null; imageUrl: string | null; slug?: string | null } | null;
  /** "No. 002": their place on the nomination's catalyst list. */
  number: string;
  /** Their own post, cut to fit; null without one (the person then fills the middle). */
  quote: string | null;
  stats: CatalystCardStat[];
  /** Their page as printed in the corner (`dlogos.xyz/c/<handle>`). */
  pageLabel: string;
}

export const CANDIDATE_LABEL: Record<CandidateKind, string> = {
  "nomination-default": "Nomination · default",
  "nomination-milestone": "Nomination · milestone",
  "nomination-voices": "Nomination · voices",
  "nomination-question": "Nomination · top question",
  "nomination-catalyst": "Nomination · catalyst",
  "nomination-generic": "Nomination · generic (composer)",
  "nomination-invitation": "Nomination · invitation",
  "nomination-confirmed": "Nomination · confirmed",
  "nomination-episode-live": "Nomination · episode live",
  "nomination-video": "Nomination · fan video",
  "nomination-journey": "Nomination · journey",
  "nomination-voters": "Nomination · voters",
  "nomination-next-rung": "Nomination · next rung",
  "nomination-to-the-host": "Nomination · to the host",
  "nomination-first-movers": "Nomination · first movers",
  "nomination-rally-poster": "Nomination · rally poster",
  "nomination-pledge-pot": "Nomination · pledge pot",
  "nomination-pledge-milestone": "Nomination · pledge milestone",
  "nomination-pledge-backers": "Nomination · pledge backers",
  "nomination-pledge-backer": "Nomination · pledge, personal",
  "nomination-pledge-founding": "Nomination · founding pledge",
  "nomination-pledge-cause": "Nomination · pledge, backer and cause",
  "nomination-pledge-figure": "Nomination · pledge, the figure",
  "nomination-pledge-pair": "Nomination · pledge, the pair",
  "podcast-default": "Podcast · default",
  "podcast-leaderboard": "Podcast · top 3 guests",
  "podcast-board": "Podcast · board",
  "podcast-wall": "Podcast · wall",
  "podcast-duel": "Podcast · head to head",
  "podcast-crowd": "Podcast · crowd",
  "podcast-podium": "Podcast · podium",
  "speaker-default": "Speaker · default",
  "speaker-momentum": "Speaker · momentum",
  "speaker-tally": "Speaker · tally",
  "speaker-tally-centred": "Speaker · tally, centred",
  "speaker-rooms": "Speaker · rooms",
  "speaker-duel": "Speaker · head to head",
  "speaker-crowd": "Speaker · crowd",
  // The id is stable (overrides and the entity test key on it); the LABEL says
  // what the card draws, and since v5 that is the ring at the top of a board.
  "speaker-plinth": "Speaker · top of the board",
  "nomination-voter": "Nomination · voter, personal",
  "nomination-boost": "Nomination · boost, personal",
  "episode-moment": "Episode · moment",
  "poll-default": "Poll · default",
  "nomination-catalyst-card": "Nomination · catalyst card",
};

/** Which entity a kind is drawn from; the preview's search groups by this. */
export type CandidateEntity = "nomination" | "podcast" | "speaker" | "episode" | "poll";

export const CANDIDATE_ENTITY: Record<CandidateKind, CandidateEntity> = {
  "nomination-default": "nomination",
  "nomination-milestone": "nomination",
  "nomination-voices": "nomination",
  "nomination-question": "nomination",
  "nomination-catalyst": "nomination",
  "nomination-generic": "nomination",
  "nomination-invitation": "nomination",
  "nomination-confirmed": "nomination",
  "nomination-episode-live": "nomination",
  "nomination-video": "nomination",
  "nomination-journey": "nomination",
  "nomination-voters": "nomination",
  "nomination-next-rung": "nomination",
  "nomination-to-the-host": "nomination",
  "nomination-first-movers": "nomination",
  "nomination-rally-poster": "nomination",
  "nomination-pledge-pot": "nomination",
  "nomination-pledge-milestone": "nomination",
  "nomination-pledge-backers": "nomination",
  "nomination-pledge-backer": "nomination",
  "nomination-pledge-founding": "nomination",
  "nomination-pledge-cause": "nomination",
  "nomination-pledge-figure": "nomination",
  "nomination-pledge-pair": "nomination",
  "podcast-default": "podcast",
  "podcast-leaderboard": "podcast",
  "podcast-board": "podcast",
  "podcast-wall": "podcast",
  "podcast-duel": "podcast",
  "podcast-crowd": "podcast",
  "podcast-podium": "podcast",
  "speaker-default": "speaker",
  "speaker-momentum": "speaker",
  "speaker-tally": "speaker",
  "speaker-tally-centred": "speaker",
  "speaker-rooms": "speaker",
  "speaker-duel": "speaker",
  "speaker-crowd": "speaker",
  "speaker-plinth": "speaker",
  "nomination-voter": "nomination",
  "nomination-boost": "nomination",
  "episode-moment": "episode",
  "poll-default": "poll",
  "nomination-catalyst-card": "nomination",
};
