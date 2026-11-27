/**
 * Canvas Share candidates — the PROD SNAPSHOT.
 *
 * Real figures and image URLs read from https://dlogos.xyz's public API on
 * 2026-08-18 (browser User-Agent, g47), hardcoded so the preview can render the
 * six defaults with production data while its own dev server reads STAGING.
 * Nothing here is invented: every count is the endpoint's number on that day,
 * every URL the endpoint's. When the numbers look stale, re-pull; do not edit
 * a figure by hand.
 *
 * Sources: `/api/v2/podcasts/{id}/nominations` (pair counts, recent public
 * voters, top 3, `?x_handle=&days=90` windowed counts per show),
 * `/api/v2/podcasts?sort_by=votes_count` (the show's nominations_count /
 * votes_count), `/api/v2/speakers/{slug}/nominations` (a speaker's shows),
 * `/api/v2/profiles/search` (photos); wave 3 adds `?limit_signatures=60` (the
 * comments), `/api/v2/topics?type=question&sort_by=votes` (the top question)
 * and `/api/v2/podcasts/{id}/nominations/{handle}/catalysts` (the catalyst).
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
import { resolvePersonImage, resolveShowImage } from "../shared/resolve";

export const PROD_SNAPSHOT_TAKEN_AT = "2026-08-18";

const SAYLOR = {
  name: "Michael Saylor",
  imageUrl: resolvePersonImage("https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg"),
};
const HEART = {
  name: "Richard Heart",
  imageUrl: resolvePersonImage("https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg"),
};
const JRE = {
  name: "The Joe Rogan Experience",
  imageUrl: resolveShowImage("https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress"),
};

/** Michael Saylor on The Joe Rogan Experience: 333 votes; the four latest public voters (no photos on prod, so initials). */
const saylorOnJre: NominationCardData = {
  guest: SAYLOR,
  podcast: JRE,
  votes: 333,
  recentVoters: [
    { name: "ankit bhatia", imageUrl: null },
    { name: "Sufyan Qureshi", imageUrl: null },
    { name: "sufyan qureshi", imageUrl: null },
    { name: "Steven Chen", imageUrl: null },
  ],
};

/** The Joe Rogan Experience: 218 guests nominated, 3107 votes; top 3 by votes. */
const jre: PodcastCardData = {
  podcast: JRE,
  nominationsCount: 218,
  votesTotal: 3107,
  topGuests: [
    { guest: { name: "Richard Heart", imageUrl: resolvePersonImage("https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg") }, votes: 1186 },
    { guest: { name: "Lily Tang Williams", imageUrl: resolvePersonImage("https://pbs.twimg.com/profile_images/1908203600603418624/yBZDvBiL.jpg") }, votes: 890 },
    { guest: { name: "Michael Saylor", imageUrl: resolvePersonImage("https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg") }, votes: 333 },
  ],
};

/** Michael Saylor across 7 shows: 403 votes (podcast-side counts summed). */
const saylor: SpeakerCardData = {
  speaker: SAYLOR,
  showsCount: 7,
  votesTotal: 403,
  topShows: [
    { show: { name: "The Joe Rogan Experience", imageUrl: resolveShowImage("https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress") }, votes: 333 },
    { show: { name: "WTF is with Nikhil Kamath", imageUrl: resolveShowImage("https://files.hubhopper.com/podcast/464742/1400x1400/wtf-is-with-nikhil-kamath.jpeg?v=1749706130344399221") }, votes: 29 },
    { show: { name: "Dwarkesh Podcast", imageUrl: resolveShowImage("https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg") }, votes: 16 },
  ],
};

/**
 * Richard Heart, the last 90 days: 1208 of his 1275 votes landed in the window
 * (his JRE campaign ran April to July). Chosen for the momentum default because
 * it is the one real surge on prod this quarter; Saylor's 90-day figure is 43.
 */
const heartMomentum: SpeakerMomentumData = {
  speaker: HEART,
  windowDays: 90,
  votesInWindow: 1208,
  votesTotal: 1275,
  showsCount: 7,
  topShowsInWindow: [
    { show: { name: "The Joe Rogan Experience", imageUrl: resolveShowImage("https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress") }, votes: 1123 },
    { show: { name: "The Tucker Carlson Show", imageUrl: resolveShowImage("https://megaphone.imgix.net/podcasts/d49d875e-88b1-11ee-bf49-4fc1a951b0d3/image/ffa3607b1efa2f98145bfc877e1313b9.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress") }, votes: 49 },
    { show: { name: "Shawn Ryan Show", imageUrl: resolveShowImage("https://megaphone.imgix.net/podcasts/c8f5c08a-65ec-11ed-9372-0ba8e8e7be01/image/db5ccecdf2c7562d03db681d37d4c9b1.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress") }, votes: 13 },
  ],
};

/** Saylor's own 90-day momentum, for the search default of that kind. */
const saylorMomentum: SpeakerMomentumData = {
  speaker: SAYLOR,
  windowDays: 90,
  votesInWindow: 43,
  votesTotal: 403,
  showsCount: 7,
  topShowsInWindow: [
    { show: { name: "The Joe Rogan Experience", imageUrl: resolveShowImage("https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress") }, votes: 30 },
    { show: { name: "Dwarkesh Podcast", imageUrl: resolveShowImage("https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg") }, votes: 5 },
    { show: { name: "WTF is with Nikhil Kamath", imageUrl: resolveShowImage("https://files.hubhopper.com/podcast/464742/1400x1400/wtf-is-with-nikhil-kamath.jpeg?v=1749706130344399221") }, votes: 4 },
  ],
};

/**
 * VOICES: three real public comments on the Saylor/JRE nomination (of 21 with
 * comments in the latest 60 signatures), verbatim. Signer display names carry
 * an X-import "../../canvas-share/candidates" as a placeholder last name; the lone trailing dot is
 * stripped, nothing else is edited.
 */
const saylorVoices: NominationVoicesData = {
  guest: SAYLOR,
  podcast: JRE,
  quotes: [
    {
      text: "I would listen to @JoeRogan if he did this. I\u2019m an austinite also. He\u2019s got some competition for me though cause I listen to Kill Tony more.",
      name: "CosmicDriver",
      imageUrl: resolvePersonImage("https://pbs.twimg.com/profile_images/2031218553198727169/Qr11n9Dr.jpg"),
      role: "fan",
    },
    {
      text: "The ratios have spoken. Make it happen Joe \ud83d\udc4c",
      name: "LakeDistrict\u20bfTC",
      imageUrl: resolvePersonImage("https://pbs.twimg.com/profile_images/1876294210342514688/5AoRIviS.jpg"),
      role: "fan",
    },
    { text: "would love to see it", name: "ankit bhatia", imageUrl: null, role: "fan" },
  ],
};

/** TOP QUESTION: the most-upvoted question on the nomination (3 upvotes), verbatim. */
const saylorQuestion: NominationQuestionData = {
  guest: SAYLOR,
  podcast: JRE,
  question:
    "Given MicroStrategy is heavily leveraged on Bitcoin options, what does Saylor make of reports that current market conditions might trigger a death spiral?",
  asker: { name: "dLogos", imageUrl: resolvePersonImage("dlogosxyz_1967611273828556800_fLJ6U_B4.jpg") },
  wantCount: 3,
};

/** CATALYST: Pete Rizzo, the nomination's real catalyst row, descriptor verbatim. */
const saylorCatalyst: NominationCatalystData = {
  guest: SAYLOR,
  podcast: JRE,
  catalyst: { name: "Pete Rizzo", imageUrl: resolvePersonImage("https://pbs.twimg.com/profile_images/2011439030156836864/-z_VFH_H.jpg") },
  descriptor:
    "I was in the room when #Bitcoin changed the world. Fmr CoinDesk, Fmr Bitcoin Magazine. Building @BTCTreasuries. Read what I saw \u2192 https://t.co/fS0v8Mpr2X",
};

/**
 * GENERIC: the composer's card. The text is a SAMPLE an admin would type (the
 * preview's inputs replace it live); the 333 is the pair's real count.
 */
const saylorGeneric: NominationGenericData = {
  guest: SAYLOR,
  podcast: JRE,
  headline: "The conversation 333 fans keep asking for.",
  body: "Every vote is public and counted, one per fan. Add yours and move this one up the board.",
};

/** INVITATION: the ask-card, pair only, no counts by design. */
const saylorInvitation: NominationInvitationData = { guest: SAYLOR, podcast: JRE };

/**
 * The OUTCOME families hold NO real fact on prod (no episode has been
 * confirmed or published through dLogos, no approved fan video, no
 * appearance history in the DB), so the snapshot leaves them withheld and the
 * preview shows the reason; the stress fixtures render the compositions.
 */
const saylorConfirmed: NominationConfirmedData = { guest: SAYLOR, podcast: JRE, confirmedOn: null };
const saylorEpisode: NominationEpisodeData = { guest: SAYLOR, podcast: JRE, episodeTitle: null, thumbnailUrl: null };
const saylorVideo: NominationVideoData = { guest: SAYLOR, podcast: JRE, thumbnailUrl: null, fan: null };
const saylorJourney: NominationJourneyData = { guest: SAYLOR, podcast: JRE, priorShows: [] };

/**
 * THE MONEY FAMILIES, AND PROD'S ANSWER IS "NOTHING YET".
 *
 * Pledging is dark on production behind `pledging-v1`, so no pledge exists to
 * snapshot and every figure here is null. That is the honest state rather than
 * a gap in the pull: the four counting families withhold with their reason, and
 * the FOUNDING ask is available, which is exactly right — an empty board is the
 * one pledge card that is true on the day the feature launches. The stress
 * fixtures carry the synthetic positions the compositions are reviewed against.
 */
const saylorPledge: NominationPledgeData = {
  guest: SAYLOR,
  podcast: JRE,
  totalAmountCents: null,
  backerCount: null,
  backers: [],
  privateBackerCount: null,
  beneficiary: null,
};
const saylorPledgeFounding: NominationPledgeFoundingData = { guest: SAYLOR, podcast: JRE, backerCount: null, beneficiary: null };
const saylorPledgeBacker: NominationPledgeBackerData = { guest: SAYLOR, podcast: JRE, amountLabel: null, backerName: null };
/** A fan's own pledge: nobody's, on prod. The three templates withhold with their reasons. */
const saylorPledgeCard: NominationPledgeCardData = { guest: SAYLOR, podcast: JRE, amountCents: null, backer: null, beneficiary: null };

export const PROD_SNAPSHOT = {
  nomination: saylorOnJre,
  voices: saylorVoices,
  question: saylorQuestion,
  catalyst: saylorCatalyst,
  generic: saylorGeneric,
  invitation: saylorInvitation,
  confirmed: saylorConfirmed,
  episode: saylorEpisode,
  video: saylorVideo,
  journey: saylorJourney,
  pledge: saylorPledge,
  pledgeFounding: saylorPledgeFounding,
  pledgeBacker: saylorPledgeBacker,
  pledgeCard: saylorPledgeCard,
  podcast: jre,
  speaker: saylor,
  speakerMomentum: heartMomentum,
  saylorMomentum,
} as const;
