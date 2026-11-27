/**
 * Canvas Share candidates — STRESS fixtures: the shapes real data throws at a
 * card that the prod snapshot happens not to (long names, an X-less speaker,
 * missing artwork, an empty board, an unmeasured window, a board of one, a
 * single show, a 1-vote row beside 4-digit counts). Labelled synthetic on the
 * preview; never mistaken for a snapshot. Names are real public figures with
 * no photo attached (the point is the initials fallback), counts are chosen to
 * hit the edge (0, 1, unknown, the ladder, the floor) rather than to describe
 * anyone.
 *
 * `STRESS_FIXTURES` is the first variant of each entity; `STRESS_VARIANTS`
 * carries every variant the preview renders in stress mode, each with the
 * defect it exists to show.
 */

import type {
  NominationCardData,
  NominationPledgeBackerData,
  NominationPledgeCardData,
  NominationPledgeData,
  NominationPledgeFoundingData,
  NominationCatalystData,
  NominationConfirmedData,
  NominationEpisodeData,
  NominationGenericData,
  NominationInvitationData,
  NominationJourneyData,
  NominationQuestionData,
  NominationVideoData,
  NominationVoicesData,
  PodcastCardData,
  SpeakerCardData,
  SpeakerMomentumData,
} from "../shared/types";

const longGuest = { name: "Alexandria Ocasio-Cortez", imageUrl: null };
const longShow = { name: "The Diary Of A CEO with Steven Bartlett", imageUrl: null };
/** 47 characters: the review's ellipsis stress name. */
const LONGEST_NAME = "Maximilian Alexander von Habsburg-Lothringen II";
const longestGuest = { name: LONGEST_NAME, imageUrl: null };
const jre = { name: "The Joe Rogan Experience", imageUrl: null };
const dwarkesh = { name: "Dwarkesh Podcast", imageUrl: null };
const russian = { name: "Comprehensible Russian Podcast | Learn Russian with Max", imageUrl: null };

export interface StressVariant<T> {
  /** What this shape stresses, for the preview's meta line. */
  label: string;
  data: T;
}

const nomination: StressVariant<NominationCardData>[] = [
  {
    label: "1 vote, long names: no hero numeral (the launch card); milestone withheld below the first rung",
    data: { guest: longGuest, podcast: longShow, votes: 1, recentVoters: [] },
  },
  {
    label: "47-char guest, 1,040 votes, four voters: the wrapped line and the voter-row cap",
    data: {
      guest: longestGuest,
      podcast: longShow,
      votes: 1040,
      recentVoters: [
        { name: "ankit bhatia", imageUrl: null },
        { name: "Sufyan Qureshi", imageUrl: null },
        { name: "Steven Chen", imageUrl: null },
        { name: "Priya Natarajan", imageUrl: null },
      ],
    },
  },
];

const ctaSaylor = { name: "Michael Saylor", imageUrl: null };
const hardFork = { name: "Hard Fork", imageUrl: null };

/** JRE-scale overflow: the "+N" chip must compact ("+12.3k"), never clip. */
const bigOverflow: StressVariant<NominationCardData> = {
  label: "12,345 votes, four voters: the +N chip compacts to +12.3k and fits the hex core",
  data: {
    guest: ctaSaylor,
    podcast: jre,
    votes: 12345,
    recentVoters: [
      { name: "ankit bhatia", imageUrl: null },
      { name: "Sufyan Qureshi", imageUrl: null },
      { name: "Steven Chen", imageUrl: null },
      { name: "Priya Natarajan", imageUrl: null },
    ],
  },
};

/** The 1-fan stack: one hex + the "+N" chip carrying the rest of the count. */
const oneVoter: StressVariant<NominationCardData> = {
  label: "300 votes, ONE recent voter: a 1-hex stack with a +299 chip",
  data: { guest: ctaSaylor, podcast: jre, votes: 300, recentVoters: [{ name: "Priya Natarajan", imageUrl: null }] },
};

/** CTA override shapes (admin-configurable button): the fit rule, none, and the light goldOutline. */
const nominationCta: StressVariant<NominationCardData>[] = [
  {
    label: "CTA gold with a 22-char custom label: the pill grows, steps down before ellipsis at 360",
    data: { guest: ctaSaylor, podcast: jre, votes: 333, cta: { label: "Back this conversation", style: "gold" } },
  },
  {
    label: "CTA none: the button region stays empty, nothing reflows, the site label stays",
    data: { guest: ctaSaylor, podcast: jre, votes: 333, cta: { label: "", style: "none" } },
  },
  {
    label: "CTA goldOutline (light check: gold-ink border + label on paper)",
    data: { guest: ctaSaylor, podcast: jre, votes: 333, cta: { label: "Vote for this dialogue", style: "goldOutline" } },
  },
];

const podcast: StressVariant<PodcastCardData>[] = [
  {
    label: "empty board: one line, Nominate; leaderboard withheld",
    data: { podcast: russian, nominationsCount: 0, votesTotal: null, topGuests: [] },
  },
  {
    label: "47-char leader beside 4-digit counts and a 1-vote row: name-only ellipsis, fixed count column",
    data: {
      podcast: russian,
      nominationsCount: 3,
      votesTotal: 2190,
      topGuests: [
        { guest: longestGuest, votes: 1186 },
        { guest: longGuest, votes: 1003 },
        { guest: { name: "Lily Tang Williams", imageUrl: null }, votes: 1 },
      ],
    },
  },
  {
    label: "a board of one: no leader, the guest and their count; leaderboard withheld",
    data: { podcast: dwarkesh, nominationsCount: 1, votesTotal: 2, topGuests: [{ guest: longGuest, votes: 2 }] },
  },
];

const speaker: StressVariant<SpeakerCardData>[] = [
  {
    label: "unknown counts, no shows: the question headline and no facts",
    data: { speaker: { name: "Jamie Lee Curtis", imageUrl: null }, showsCount: null, votesTotal: null, topShows: [] },
  },
  {
    label: "zero open nominations: 'No open nominations yet.', never '0 votes' (review NEW-2)",
    data: { speaker: { name: "Jamie Lee Curtis", imageUrl: null }, showsCount: 0, votesTotal: 0, topShows: [] },
  },
  {
    label: "showsCount 1 with no row to name: the question headline, never 'on 1 show' (review NEW-3)",
    data: { speaker: longGuest, showsCount: 1, votesTotal: 1, topShows: [] },
  },
  {
    label: "one show: the headline names it, the plate carries the count, no leads-with",
    data: { speaker: longGuest, showsCount: 1, votesTotal: 2, topShows: [{ show: dwarkesh, votes: 2 }] },
  },
  {
    label: "47-char speaker, long leading show, three shows: 2-line headline cap and name-only ellipsis",
    data: {
      speaker: longestGuest,
      showsCount: 3,
      votesTotal: 1240,
      topShows: [
        { show: longShow, votes: 1186 },
        { show: jre, votes: 49 },
        { show: dwarkesh, votes: 5 },
      ],
    },
  },
];

const speakerMomentum: StressVariant<SpeakerMomentumData>[] = [
  {
    label: "unmeasured window: withheld",
    data: { speaker: { name: "Jamie Lee Curtis", imageUrl: null }, windowDays: 7, votesInWindow: null, votesTotal: null, showsCount: null, topShowsInWindow: [] },
  },
  {
    label: "one show in the window: plate and sentence, no bar",
    data: { speaker: { name: "Michael Saylor", imageUrl: null }, windowDays: 90, votesInWindow: 67, votesTotal: 1040, showsCount: 1, topShowsInWindow: [{ show: jre, votes: 67 }] },
  },
  {
    label: "below the floor: withheld",
    data: { speaker: longGuest, windowDays: 30, votesInWindow: 4, votesTotal: 12, showsCount: 1, topShowsInWindow: [{ show: dwarkesh, votes: 4 }] },
  },
];

// ─── Wave 3: the inventory families ─────────────────────────────────────────

const voices: StressVariant<NominationVoicesData>[] = [
  {
    label: "one long quote from the HOST (a reaction): big quote, gold ring not a hex, 4-line wrap",
    data: {
      guest: longGuest,
      podcast: jre,
      quotes: [
        {
          // A fictional host: invented speech never sits in a real person's mouth.
          text: "She is one of the sharpest communicators in American politics and the audience has asked for this conversation for two straight years, so I would clear the calendar for it.",
          name: "Dana Whitfield",
          imageUrl: null,
          role: "host",
        },
      ],
    },
  },
  {
    label: "three stacked fan quotes, photo and initials mixed, one wrapping long",
    data: {
      guest: longGuest,
      podcast: jre,
      quotes: [
        {
          text: "I have wanted this one for years and I genuinely think it would be the most argued-about episode of the decade, in the best way.",
          name: "Priya Natarajan",
          imageUrl: null,
          role: "fan",
        },
        { text: "would love to see it", name: "ankit bhatia", imageUrl: null, role: "fan" },
        { text: "Long overdue.", name: "Steven Chen", imageUrl: null, role: "fan" },
      ],
    },
  },
];

const voicesShort: StressVariant<NominationVoicesData>[] = [
  {
    label: "one-word quote: the size ladder posters it, the mini pair anchors the subject",
    data: { guest: { name: "Grimes", imageUrl: null }, podcast: hardFork, quotes: [{ text: "Yes.", name: "Steven Chen", imageUrl: null, role: "fan" }] },
  },
  {
    label: "two short quotes: the stack centres in the band, no void above the attribution",
    data: {
      guest: { name: "Grimes", imageUrl: null },
      podcast: hardFork,
      quotes: [
        { text: "This is the one crossover I would actually cancel plans to hear the day it drops.", name: "Priya Natarajan", imageUrl: null, role: "fan" },
        { text: "Long overdue.", name: "Steven Chen", imageUrl: null, role: "fan" },
      ],
    },
  },
  {
    label: "a GUEST reaction: the same person quoted and backed, gold at the quote AND the attribution",
    data: {
      guest: { name: "Alexandria Ocasio-Cortez", imageUrl: null },
      podcast: jre,
      // A fictional line in the guest's mouth would be a real person's invented
      // speech; this stays a placeholder-shaped reaction, never a claim.
      quotes: [{ text: "I would do this one tomorrow if the invite came.", name: "Alexandria Ocasio-Cortez", imageUrl: null, role: "guest" }],
    },
  },
];

const question: StressVariant<NominationQuestionData>[] = [
  {
    label: "long question, 12,345 upvotes, asker hex: 4-line wrap and the plural verb",
    data: {
      guest: longestGuest,
      podcast: longShow,
      question:
        "You have said central banks will hold Bitcoin within a decade; if the next two years bring the opposite, what specifically would you concede you got wrong, and what would you do about your own balance sheet?",
      asker: { name: "Priya Natarajan", imageUrl: null },
      wantCount: 12345,
    },
  },
  {
    label: "1 upvote, no asker known: '1 fan wants this asked', no hex",
    data: { guest: longGuest, podcast: dwarkesh, question: "What data would change your mind?", asker: null, wantCount: 1 },
  },
];

const catalyst: StressVariant<NominationCatalystData>[] = [
  {
    label: "47-char catalyst, long descriptor, no photo: initials ring, 2-line ellipsis",
    data: {
      guest: longGuest,
      podcast: longShow,
      catalyst: { name: LONGEST_NAME, imageUrl: null },
      descriptor:
        "Historian of European royalty, author of three books on succession law, host of an archive project spanning four centuries of correspondence and a lecture series taught on two continents.",
    },
  },
  {
    label: "a raw X bio: hashtags and an @-plug stay, the t.co arrow and truncation stub go, cut at the sentence",
    data: {
      guest: ctaSaylor,
      podcast: jre,
      catalyst: { name: "Pete Rizzo", imageUrl: null },
      descriptor: "I was in the room when #Bitcoin changed the world. Fmr CoinDesk, Fmr Bitcoin Magazine. Building @BTCTreasuries. Read what I saw →…",
    },
  },
  {
    label: "a descriptor that is only a pointer: nothing survives sanitization, the line is omitted (no hole)",
    data: {
      guest: ctaSaylor,
      podcast: jre,
      catalyst: { name: "Pete Rizzo", imageUrl: null },
      descriptor: "https://t.co/abc123 →…",
    },
  },
];

const generic: StressVariant<NominationGenericData>[] = [
  {
    label: "long headline and body: the 1/84 to 2/66 to 3/48 ladder lands on 3 lines",
    data: {
      guest: longestGuest,
      podcast: longShow,
      headline: "The succession-law conversation nobody else will host, with the one person who has read all four centuries of the archive.",
      body: "Votes are public and counted, one per fan. The board decides who the show hears about next, and this one has been climbing for a month.",
    },
  },
  {
    label: "short headline: one line at 84, no body, the pair line alone below",
    data: { guest: ctaSaylor, podcast: jre, headline: "Ask him anything.", body: null },
  },
];

const invitation: StressVariant<NominationInvitationData>[] = [
  {
    label: "47-char guest and a 55-char show, both photo-less: 2-line centred headline, initials marks",
    data: { guest: longestGuest, podcast: russian },
  },
];

const confirmed: StressVariant<NominationConfirmedData>[] = [
  {
    label: "a confirmation date, long names: the fact and the date, no confetti",
    data: { guest: longGuest, podcast: longShow, confirmedOn: "2026-09-04" },
  },
  {
    label: "the longest pair: the line wraps to two lines, the show never cut mid-name",
    data: { guest: longestGuest, podcast: russian, confirmedOn: "2026-12-31" },
  },
];

const episode: StressVariant<NominationEpisodeData>[] = [
  {
    label: "long episode title, NO thumbnail: placeholder plate + play glyph, title wraps 3 lines",
    data: {
      guest: longGuest,
      podcast: longShow,
      episodeTitle: "Alexandria Ocasio-Cortez on housing, the algorithm economy and what the left gets wrong about growth",
      thumbnailUrl: null,
    },
  },
];

const video: StressVariant<NominationVideoData>[] = [
  {
    label: "an approved fan video (synthetic thumb: a repo asset), recorded-by hex",
    data: { guest: longGuest, podcast: jre, thumbnailUrl: "/images/landing/fans-community.webp", fan: { name: "Priya Natarajan", imageUrl: null } },
  },
];

const journey: StressVariant<NominationJourneyData>[] = [
  {
    label: "four prior chairs (Dario's real appearances, synthetic-labelled): the rising path, gold tail, ? badge",
    data: {
      guest: { name: "Dario Amodei", imageUrl: null },
      podcast: { name: "All-In Podcast", imageUrl: null },
      priorShows: [
        { name: "Lex Fridman Podcast", imageUrl: null },
        { name: "Hard Fork", imageUrl: null },
        { name: "Dwarkesh Podcast", imageUrl: null },
        { name: "No Priors", imageUrl: null },
      ],
    },
  },
  {
    label: "exactly three priors with long names: the floor of the availability rule",
    data: {
      guest: longestGuest,
      podcast: russian,
      priorShows: [{ name: longShow.name, imageUrl: null }, jre, dwarkesh],
    },
  },
  {
    label: "seven priors: the last five chairs drawn, '+2 earlier shows' at the path's start",
    data: {
      guest: { name: "Dario Amodei", imageUrl: null },
      podcast: { name: "All-In Podcast", imageUrl: null },
      priorShows: [
        { name: "The Logan Bartlett Show", imageUrl: null },
        { name: "Big Technology Podcast", imageUrl: null },
        { name: "Lex Fridman Podcast", imageUrl: null },
        { name: "Hard Fork", imageUrl: null },
        { name: "Econ 102", imageUrl: null },
        { name: "Dwarkesh Podcast", imageUrl: null },
        { name: "No Priors", imageUrl: null },
      ],
    },
  },
];


/* ── The money families ───────────────────────────────────────────────────
 *
 * SYNTHETIC AND LABELLED SO, for a reason the other fixtures do not have:
 * pledging is dark on production, so there is no real pledge anywhere to
 * snapshot. These figures describe nobody. They exist to exercise the
 * compositions at the widths money actually takes -- a three-digit total, a
 * five-digit one, a single backer, an all-private board -- and the beneficiary
 * is the every.org organization the live section's own demo state names.
 *
 * The logo is left NULL on purpose: the initials treatment is the fallback that
 * ships whenever every.org has no mark for an organization, and it is the one
 * worth looking at.
 */
const amf = { name: "Against Malaria Foundation", logoUrl: null };
const backerFans = [
  { name: "Sarah Klein", imageUrl: null },
  { name: "Marcus Webb", imageUrl: null },
  { name: "Amara Osei", imageUrl: null },
  { name: "Tomas Vidal", imageUrl: null },
  { name: "Noah Bell", imageUrl: null },
];

const pledge: Array<{ label: string; data: NominationPledgeData }> = [
  {
    label: "the section's own demo position",
    data: { guest: longGuest, podcast: jre, totalAmountCents: 46500, backerCount: 8, backers: backerFans.slice(0, 4), privateBackerCount: 1, beneficiary: amf },
  },
  {
    label: "five figures, the widest a total gets",
    data: { guest: longestGuest, podcast: russian, totalAmountCents: 1234500, backerCount: 312, backers: backerFans, privateBackerCount: 47, beneficiary: amf },
  },
  {
    label: "one backer, nobody private",
    data: { guest: longGuest, podcast: dwarkesh, totalAmountCents: 2500, backerCount: 1, backers: backerFans.slice(0, 1), privateBackerCount: 0, beneficiary: amf },
  },
  {
    label: "every backer private: counted, none drawn",
    data: { guest: longGuest, podcast: jre, totalAmountCents: 30000, backerCount: 3, backers: [], privateBackerCount: 3, beneficiary: amf },
  },
  {
    label: "no beneficiary set yet",
    data: { guest: longGuest, podcast: jre, totalAmountCents: 12000, backerCount: 5, backers: backerFans.slice(0, 3), privateBackerCount: null, beneficiary: null },
  },
];

const pledgeFounding: Array<{ label: string; data: NominationPledgeFoundingData }> = [
  { label: "the empty state, which is the launch state", data: { guest: longGuest, podcast: jre, backerCount: null, beneficiary: amf } },
  { label: "a position already taken: withheld", data: { guest: longGuest, podcast: jre, backerCount: 4, beneficiary: amf } },
];

const pledgeBacker: Array<{ label: string; data: NominationPledgeBackerData }> = [
  { label: "amount and name", data: { guest: longGuest, podcast: jre, amountLabel: "$100", backerName: "Sarah K." } },
  { label: "a backer who chose privacy: no name, no stand-in", data: { guest: longGuest, podcast: jre, amountLabel: "$100", backerName: null } },
  { label: "the widest amount", data: { guest: longestGuest, podcast: russian, amountLabel: "$12,345", backerName: "Maximilian A." } },
];

/**
 * One fan's own pledge, the rally deck's three templates. The widest figure a
 * pledge can take ($999,999, the cap is six digits), the shortest ($5), a long
 * cause name, a private backer, no cause, and the amount hidden: each exercises
 * one withhold rule or one fit rule.
 */
const stJude = { name: "St. Jude Children's Research Hospital", logoUrl: null };
const sarah = { name: "Sarah K.", imageUrl: null };
const pledgeCard: Array<{ label: string; data: NominationPledgeCardData }> = [
  { label: "a named backer, $25, the cause: all three draw", data: { guest: longGuest, podcast: jre, amountCents: 2500, backer: sarah, beneficiary: amf } },
  { label: "$999,999 and a 37-char cause: the figure steps down, the cause wraps", data: { guest: longestGuest, podcast: russian, amountCents: 99999900, backer: { name: "Maximilian A.", imageUrl: null }, beneficiary: stJude } },
  { label: "$5, the shortest figure", data: { guest: longGuest, podcast: dwarkesh, amountCents: 500, backer: sarah, beneficiary: amf } },
  { label: "a private backer: no name, no photo, no stand-in", data: { guest: longGuest, podcast: jre, amountCents: 12000, backer: null, beneficiary: amf } },
  { label: "no cause set: the cause card withholds, the figure says the pairing", data: { guest: longGuest, podcast: jre, amountCents: 2500, backer: sarah, beneficiary: null } },
  { label: "the amount hidden: only the cause card draws", data: { guest: longGuest, podcast: jre, amountCents: null, backer: sarah, beneficiary: amf } },
];

export const STRESS_VARIANTS = {
  nomination: [...nomination, oneVoter, bigOverflow, ...nominationCta],
  voices: [...voices, ...voicesShort],
  question,
  catalyst,
  generic,
  invitation,
  confirmed,
  episode,
  video,
  journey,
  podcast,
  speaker,
  speakerMomentum,
  pledge,
  pledgeFounding,
  pledgeBacker,
  pledgeCard,
} as const;

/** The first variant of each entity (the shape the preview's summaries name). */
export const STRESS_FIXTURES = {
  nomination: nomination[0].data,
  podcast: podcast[0].data,
  speaker: speaker[0].data,
  speakerMomentum: speakerMomentum[0].data,
} as const;
