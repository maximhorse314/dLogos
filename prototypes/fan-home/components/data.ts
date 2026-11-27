/**
 * SEEDED DEMO DATA for the fan home launchpad.
 *
 * Entities are REAL — every guest, show, artwork URL, slug and total vote
 * count below was verified against prod by earlier prototype pulls (match
 * 2026-07-28, delphi-landing 2026-08-01). What is INVENTED is the per-user
 * layer: which steps this fan has done, their vote dates, weekly deltas, the
 * watchlist, and takeaway counts. This is a rich static mock by design
 * (Ankit, 2026-08-05) so the page always demos populated.
 *
 * Each block names the API that would back it for real. Gaps are marked
 * NEEDS-ENDPOINT and are argued for in the design spec
 * (docs/archive/superpowers/specs/2026-08-05-fan-home-launchpad-design.md).
 */
import type { Campaign, DeliveredEpisode, Suggestion, UpdateRow, WatchEpisode } from "./types";

const JRE = {
  name: "The Joe Rogan Experience",
  slug: "the-joe-rogan-experience-684639a4",
  imageUrl:
    "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg",
};
const DWARKESH = {
  name: "Dwarkesh Podcast",
  slug: "dwarkesh-podcast-417b8c2c",
  imageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
};
const RELENTLESS = {
  name: "Relentless",
  slug: "relentless-147d8514",
  imageUrl:
    "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/38153890/38153890-1756152524931-48ddce309cd09.jpg",
};
const WTF = {
  name: "WTF is with Nikhil Kamath",
  slug: "wtf-is-with-nikhil-kamath-7a0d3fa2",
  imageUrl: "https://files.hubhopper.com/podcast/464742/1400x1400/wtf-is-with-nikhil-kamath.jpeg",
};
const MODERN_WISDOM = {
  name: "Modern Wisdom",
  slug: "modern-wisdom-5552fbe3",
  imageUrl:
    "https://megaphone.imgix.net/podcasts/a62f84c0-f8b6-11ed-a4fc-fb9e7841d45b/image/76ed638554a4be965517200d1cd5f30d.jpg",
};
const PBD = {
  name: "PBD Podcast",
  slug: "pbd-podcast-9997d141",
  imageUrl:
    "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/7893453/7893453-1741013854606-58d9598ad5825.jpg",
};
const LEX = {
  name: "Lex Fridman Podcast",
  slug: "lex-fridman-podcast-680cae3c",
  imageUrl: "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
};
const THEO = {
  name: "This Past Weekend w/ Theo Von",
  slug: "this-past-weekend-w-theo-von-a03c56f0",
  imageUrl: "https://megaphone.imgix.net/podcasts/77b32ce4-b2db-11ed-9447-83efd7382a7a/image/image.jpg",
};
const SALADINO = {
  name: "Paul Saladino MD podcast",
  slug: "paul-saladino-md-podcast-dcc753e5",
  imageUrl:
    "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/35339296/35339296-1690817446624-fc3c676aad673.jpg",
};

/**
 * The fan's campaigns — nominations they voted for or favorited.
 * Real APIs: GET /api/v2/nominations/favorites/[userId] (the campaign list),
 * GET /api/v2/nominations/hottest (live counts + weekly period counts).
 * Per-step backing is documented on STEP_META in fanLogic.ts.
 */
/**
 * `votesKnown: true` on every row: these are authored figures, so the count is
 * as known as it will ever be. The flag exists for LIVE rows, where a read that
 * has not answered must shimmer rather than print a zero.
 */
export const CAMPAIGNS: Campaign[] = [
  {
    id: "heart-jre",
    guestName: "Richard Heart",
    guestImageUrl: "https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg",
    podcastName: JRE.name,
    podcastImageUrl: JRE.imageUrl,
    href: `/podcasts/${JRE.slug}/guests/richardheartwin`,
    votes: 1185,
    votesKnown: true,
    votesThisWeek: 43,
    votedOn: "Apr 2",
    steps: { voted: true, commented: true, topic: true, shared: true, boosted: true, pledged: false },
    stepsKnown: true,
    myComment: "He will defend the PulseChain thesis under real pressure. That is the conversation.",
    sharedOn: "X",
    myTopic: "PulseChain: the case for and against, from the filings",
  },
  {
    id: "lily-jre",
    guestName: "Lily Tang Williams",
    guestImageUrl: "https://pbs.twimg.com/profile_images/1908203600603418624/yBZDvBiL.jpg",
    podcastName: JRE.name,
    podcastImageUrl: JRE.imageUrl,
    href: `/podcasts/${JRE.slug}/guests/lily4liberty`,
    votes: 890,
    votesKnown: true,
    votesThisWeek: 31,
    votedOn: "May 19",
    steps: { voted: true, commented: false, topic: true, shared: false, boosted: false, pledged: false },
    stepsKnown: true,
    myTopic: "Growing up under Mao, then running for office in New Hampshire",
  },
  {
    id: "saylor-jre",
    guestName: "Michael Saylor",
    guestImageUrl: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
    podcastName: JRE.name,
    podcastImageUrl: JRE.imageUrl,
    href: `/podcasts/${JRE.slug}/guests/saylor`,
    votes: 333,
    votesKnown: true,
    votesThisWeek: 12,
    votedOn: "Jun 7",
    steps: { voted: true, commented: true, topic: false, shared: false, boosted: false, pledged: false },
    stepsKnown: true,
    myComment: "Bitcoin treasuries are a board question now. Push him on the downside case.",
  },
  {
    id: "musk-relentless",
    guestName: "Elon Musk",
    guestImageUrl:
      "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/speaker-profile-images/elonmusk.webp",
    podcastName: RELENTLESS.name,
    podcastImageUrl: RELENTLESS.imageUrl,
    href: `/podcasts/${RELENTLESS.slug}/guests/elonmusk`,
    votes: 175,
    votesKnown: true,
    votesThisWeek: 9,
    votedOn: "Jul 12",
    steps: { voted: true, commented: false, topic: false, shared: true, boosted: false, pledged: false },
    stepsKnown: true,
    sharedOn: "X",
  },
  {
    // Favorited, never voted — the launchpad's sharpest case: the next step
    // is the one only this fan can take, and it finishes a milestone.
    id: "mahindra-wtf",
    guestName: "Anand Mahindra",
    guestImageUrl: "https://pbs.twimg.com/profile_images/1660212046779252737/fwUV5epW.jpg",
    podcastName: WTF.name,
    podcastImageUrl: WTF.imageUrl,
    href: `/podcasts/${WTF.slug}/guests/anandmahindra`,
    votes: 95,
    votesKnown: true,
    votesThisWeek: 6,
    votedOn: null,
    steps: { voted: false, commented: false, topic: false, shared: true, boosted: false, pledged: false },
    stepsKnown: true,
    sharedOn: "X",
  },
];

/**
 * Persona-level seeded figures with no checklist derivation. Questions filed
 * would come from topics type=question by creator — NEEDS-ENDPOINT (no
 * creator_id filter on /api/v2/topics today).
 */
export const PERSONA = {
  firstName: "Alex",
  questionsFiled: 3,
  questions: [
    { text: "What would make you sell?", campaignId: "saylor-jre" },
    { text: "Would you debate a critic live, on air?", campaignId: "heart-jre" },
    { text: "What does the US get wrong about Indian manufacturing?", campaignId: "mahindra-wtf" },
  ],
};

/**
 * "Updates on your campaigns" — activity arriving on the things this fan
 * backs. Actor names are FICTIONAL (real supporters are never named in a
 * prototype dataset — the match rule); the campaigns are real. Backing:
 * per-nomination signatures + per-podcast activity endpoints exist, but a
 * unified "activity on what I back" feed is NEEDS-ENDPOINT.
 */
export const UPDATES: UpdateRow[] = [
  { id: "u1", kind: "vote", actorName: "Mara Ellis", text: "voted for Richard Heart on The Joe Rogan Experience", campaignId: "heart-jre", timeAgo: "14m" },
  { id: "u2", kind: "milestone", actorName: null, text: "Lily Tang Williams passed 850 votes", campaignId: "lily-jre", timeAgo: "2h" },
  { id: "u3", kind: "comment", actorName: "Devin Okafor", text: "commented on Michael Saylor's nomination", campaignId: "saylor-jre", timeAgo: "5h" },
  { id: "u4", kind: "vote", actorName: "Priya Raman", text: "voted for Elon Musk on Relentless", campaignId: "musk-relentless", timeAgo: "8h" },
  { id: "u5", kind: "topic", actorName: "Tom Lindqvist", text: "filed a topic on Richard Heart's nomination", campaignId: "heart-jre", timeAgo: "1d" },
  { id: "u6", kind: "vote", actorName: "Sofia Marchetti", text: "voted for Anand Mahindra on WTF is with Nikhil Kamath", campaignId: "mahindra-wtf", timeAgo: "1d" },
];

/**
 * Real APIs: GET /api/v2/episodes/my-watchlist (deep auth),
 * GET /api/v2/episode-activity/[profileId] (favorites),
 * GET /api/v2/podcasts/[id]/episodes-rss?processed=1 (breakdown flag).
 * Episode titles/dates are real prod episodes (2026-08-01 pull); takeaway
 * counts and watchlist membership are seeded.
 */
export const WATCH_EPISODES: WatchEpisode[] = [
  {
    id: "jre-2533",
    title: "#2533 – Diana Pasulka",
    podcastName: JRE.name,
    imageUrl:
      "https://megaphone.imgix.net/podcasts/3e41b214-8ba4-11f1-9b3e-6700767b4af0/image/3b34418dc009c084df68d2d39c7be423.jpg",
    href: `/podcasts/${JRE.slug}`,
    durationMin: 164,
    takeawaysCount: 14,
    factChecked: true,
    kind: "watchlist",
  },
  {
    id: "dwarkesh-adam-brown",
    title: "Adam Brown – A deep but accessible introduction to general relativity",
    podcastName: DWARKESH.name,
    imageUrl: "https://substackcdn.com/feed/podcast/69345/post/206445844/28bd507f0e6d2c4df17b95403744bf35.jpg",
    href: `/podcasts/${DWARKESH.slug}`,
    durationMin: 98,
    takeawaysCount: 11,
    factChecked: true,
    kind: "watchlist",
  },
  {
    id: "dwarkesh-grant-sanderson",
    title: "Grant Sanderson – AI and the future of math",
    podcastName: DWARKESH.name,
    imageUrl: "https://substackcdn.com/feed/podcast/69345/post/204275916/607ee1c43e58194867668248c0c77604.jpg",
    href: `/podcasts/${DWARKESH.slug}`,
    durationMin: 94,
    takeawaysCount: 9,
    factChecked: false,
    kind: "favorite",
  },
];

/**
 * NEEDS-ENDPOINT + demo: the nomination → published episode link exists in
 * the DB (episodes.campaign_guest_profile_id) but only server-side, and no
 * episode has aired through dLogos yet — this card is the aspirational
 * payoff state, seeded on a real guest + real show pairing.
 */
export const DELIVERED: DeliveredEpisode = {
  guestName: "David Senra",
  guestImageUrl: null,
  podcastName: MODERN_WISDOM.name,
  votedOn: "May 12",
  airedOn: "Jul 28",
  href: `/podcasts/${MODERN_WISDOM.slug}`,
};

/**
 * Real API: GET /api/v2/nominations/recommended (develop, PR #1952) fed by
 * the fan's favorites, topped up from /api/v2/nominations/hottest. Every row
 * is a REAL prod nomination with its real vote count (match pull 2026-07-28).
 *
 * `reason` records which ranking source produced the row (speaker-source,
 * podcast-source, trending top-up). It is deliberately NOT rendered any more
 * — the kicker above each face was noise (Ankit, 2026-08-05) — but it stays
 * on the type because that is what the recommender actually returns.
 */
export const SUGGESTIONS: Suggestion[] = [
  {
    id: "danwang-dwarkesh",
    guestName: "Dan Wang",
    guestImageUrl: "https://pbs.twimg.com/profile_images/1892309422052941824/NcUExJD0.jpg",
    podcastName: DWARKESH.name,
    podcastImageUrl: DWARKESH.imageUrl,
    votes: 12,
    reason: "Because you follow Dwarkesh Podcast",
    href: `/podcasts/${DWARKESH.slug}/guests/danwwang`,
  },
  {
    id: "newsom-jre",
    guestName: "Gavin Newsom",
    guestImageUrl: "https://pbs.twimg.com/profile_images/1405191782984413184/AJ3ar-ad.jpg",
    podcastName: JRE.name,
    podcastImageUrl: JRE.imageUrl,
    votes: 3,
    reason: "Because you back 3 campaigns on JRE",
    href: `/podcasts/${JRE.slug}/guests/gavinnewsom`,
  },
  {
    id: "bryan-saladino",
    guestName: "Bryan Johnson",
    guestImageUrl: "https://pbs.twimg.com/profile_images/1888004001872101378/jVNJQ-iu.jpg",
    podcastName: SALADINO.name,
    podcastImageUrl: SALADINO.imageUrl,
    votes: 6,
    reason: "Trending across dLogos this week",
    href: `/podcasts/${SALADINO.slug}/guests/bryan_johnson`,
  },
  {
    id: "smil-dwarkesh",
    guestName: "Vaclav Smil",
    guestImageUrl: "https://pbs.twimg.com/profile_images/1144926590/vaclav-smil.jpg",
    podcastName: DWARKESH.name,
    podcastImageUrl: DWARKESH.imageUrl,
    votes: 25,
    reason: "Because you follow Dwarkesh Podcast",
    href: `/podcasts/${DWARKESH.slug}/guests/vaclavsmil`,
  },
  {
    id: "datarepublican-pbd",
    guestName: "DataRepublican",
    guestImageUrl: "https://pbs.twimg.com/profile_images/1807813962236645376/li41KShP.jpg",
    podcastName: PBD.name,
    podcastImageUrl: PBD.imageUrl,
    votes: 65,
    reason: "Trending across dLogos this week",
    href: `/podcasts/${PBD.slug}/guests/datarepublican`,
  },
  {
    id: "baird-lex",
    guestName: "Leemon Baird",
    guestImageUrl: "https://pbs.twimg.com/profile_images/914199620556935169/as44o2MI_400x400.jpg",
    podcastName: LEX.name,
    podcastImageUrl: LEX.imageUrl,
    votes: 33,
    reason: "Because you back crypto nominations",
    href: `/podcasts/${LEX.slug}/guests/leemonbaird`,
  },
  {
    id: "aoc-theo",
    guestName: "Alexandria Ocasio-Cortez",
    guestImageUrl: "https://pbs.twimg.com/profile_images/923274881197895680/AbHcStkl.jpg",
    podcastName: THEO.name,
    podcastImageUrl: THEO.imageUrl,
    votes: 7,
    reason: "Trending across dLogos this week",
    href: `/podcasts/${THEO.slug}/guests/aoc`,
  },
];
