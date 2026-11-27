import { buildDeck } from "./deckLogic";
import type { MatchFriend, MatchItem, MatchShow, MatchSpeaker } from "./types";

/**
 * Seed data for the Match prototype.
 *
 * The `live` rooms are real nominations pulled from the production explore API
 * (vote counts as of 2026-07-28), so the deck reads like the real product
 * rather than lorem. The `fresh` pairings are deliberately invented — that's
 * the point of that card kind: a speaker × show combination nobody has opened
 * yet. Friends are fictional; no real supporter is named here.
 *
 * Nothing is fetched. Swap this file for a hook when the surface graduates.
 */

const SHOWS = {
  jre: {
    id: "23bc333e-295a-48d9-b873-0e3d5e882f95",
    name: "The Joe Rogan Experience",
    host: "Joe Rogan",
    slug: "the-joe-rogan-experience-684639a4",
    imageUrl:
      "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg",
  },
  dwarkesh: {
    id: "dwarkesh",
    name: "Dwarkesh Podcast",
    host: "Dwarkesh Patel",
    slug: "dwarkesh-podcast-417b8c2c",
    imageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
  },
  lex: {
    id: "lex",
    name: "Lex Fridman Podcast",
    host: "Lex Fridman",
    slug: "lex-fridman-podcast-680cae3c",
    imageUrl: "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
  },
  relentless: {
    id: "relentless",
    name: "Relentless",
    host: "John Rich",
    slug: "relentless-147d8514",
    imageUrl:
      "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/38153890/38153890-1756152524931-48ddce309cd09.jpg",
  },
  wtf: {
    id: "wtf",
    name: "WTF is with Nikhil Kamath",
    host: "Nikhil Kamath",
    slug: "wtf-is-with-nikhil-kamath-7a0d3fa2",
    imageUrl:
      "https://files.hubhopper.com/podcast/464742/1400x1400/wtf-is-with-nikhil-kamath.jpeg",
  },
  pbd: {
    id: "pbd",
    name: "PBD Podcast",
    host: "Patrick Bet-David",
    slug: "pbd-podcast-9997d141",
    imageUrl:
      "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/7893453/7893453-1741013854606-58d9598ad5825.jpg",
  },
  theo: {
    id: "theo",
    name: "This Past Weekend w/ Theo Von",
    host: "Theo Von",
    slug: "this-past-weekend-w-theo-von-a03c56f0",
    imageUrl:
      "https://megaphone.imgix.net/podcasts/77b32ce4-b2db-11ed-9447-83efd7382a7a/image/image.jpg",
  },
  impaulsive: {
    id: "impaulsive",
    name: "Impaulsive with Logan Paul",
    host: "Logan Paul",
    slug: "impaulsive-with-logan-paul-965f7049",
    imageUrl:
      "https://content.production.cdn.art19.com/images/96/92/c9/9b/9692c99b-6c8b-407b-93ad-13e430743024/e5c4f344d56ffe14a5563db590865bb1257a6f818f37375fcf2fe31e0f6c19c0e7bd3594002a7c703b91e1bed8144e3df4a4657da8e0b299c3b6aa9ebd7d5e87.jpeg",
  },
} satisfies Record<string, MatchShow>;

const SPEAKERS = {
  heart: {
    id: "richardheartwin",
    name: "Richard Heart",
    tags: ["Crypto", "PulseChain"],
    imageUrl: "https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg",
  },
  lily: {
    id: "lily4liberty",
    name: "Lily Tang Williams",
    tags: ["Liberty", "China"],
    imageUrl: "https://pbs.twimg.com/profile_images/1908203600603418624/yBZDvBiL.jpg",
  },
  saylor: {
    id: "saylor",
    name: "Michael Saylor",
    tags: ["Bitcoin", "Strategy"],
    imageUrl: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
  },
  musk: {
    id: "elonmusk",
    name: "Elon Musk",
    tags: ["Tesla", "SpaceX"],
    imageUrl:
      "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/speaker-profile-images/elonmusk.webp",
  },
  mahindra: {
    id: "anandmahindra",
    name: "Anand Mahindra",
    tags: ["Industry", "India"],
    imageUrl: "https://pbs.twimg.com/profile_images/1660212046779252737/fwUV5epW.jpg",
  },
  dataRepublican: {
    id: "datarepublican",
    name: "DataRepublican",
    tags: ["Data", "Policy"],
    imageUrl: "https://pbs.twimg.com/profile_images/1807813962236645376/li41KShP.jpg",
  },
  baird: {
    id: "leemonbaird",
    name: "Leemon Baird",
    tags: ["Consensus", "Hashgraph"],
    imageUrl: "https://pbs.twimg.com/profile_images/914199620556935169/as44o2MI_400x400.jpg",
  },
  smil: {
    id: "vaclavsmil",
    name: "Vaclav Smil",
    tags: ["Energy", "Materials"],
    imageUrl: "https://pbs.twimg.com/profile_images/1144926590/vaclav-smil.jpg",
  },
  friston: {
    id: "karlfristonnews",
    name: "Karl Friston",
    tags: ["Neuroscience", "Free energy"],
    imageUrl: "https://pbs.twimg.com/profile_images/1771569544894517248/-kxVW63A.jpg",
  },
  aoc: {
    id: "aoc",
    name: "Alexandria Ocasio-Cortez",
    tags: ["Politics", "NY-14"],
    imageUrl: "https://pbs.twimg.com/profile_images/923274881197895680/AbHcStkl.jpg",
  },
  greta: {
    id: "gretathunberg",
    name: "Greta Thunberg",
    tags: ["Climate", "Activism"],
    imageUrl: "https://pbs.twimg.com/profile_images/1459213153301053442/rL5hhpAI.jpg",
  },
} satisfies Record<string, MatchSpeaker>;

/** Fictional. Real supporters are never named in a prototype dataset. */
const FRIENDS: MatchFriend[] = [
  { id: "f1", name: "Mara Ellis" },
  { id: "f2", name: "Devin Okafor" },
  { id: "f3", name: "Priya Raman" },
  { id: "f4", name: "Tom Lindqvist" },
  { id: "f5", name: "Sofia Marchetti" },
  { id: "f6", name: "Jonas Weber" },
];

/** Deterministic friend slice — same card always shows the same faces. */
function friendsFor(seed: number, count: number): MatchFriend[] {
  return Array.from({ length: count }, (_, i) => FRIENDS[(seed + i) % FRIENDS.length]);
}

function nominationHref(show: MatchShow, speaker: MatchSpeaker): string {
  return `/podcasts/${show.slug}/guests/${speaker.id}`;
}

const LIVE_ROOMS: MatchItem[] = [
  {
    id: "live-heart-jre",
    kind: "live",
    speaker: SPEAKERS.heart,
    show: SHOWS.jre,
    status: "surging",
    votes: 1183,
    votesToday: 34,
    pledgedUsd: 4820,
    momentum: [12, 19, 24, 31, 44, 52, 71, 96],
    question: "Defend the tokenomics to someone who thinks it's a pyramid.",
    questionVotes: 412,
    reason: "You follow **The Joe Rogan Experience** · **3** people you follow voted",
    friends: friendsFor(0, 3),
    href: nominationHref(SHOWS.jre, SPEAKERS.heart),
  },
  {
    id: "live-lily-jre",
    kind: "live",
    speaker: SPEAKERS.lily,
    show: SHOWS.jre,
    status: "closingIn",
    votes: 890,
    votesToday: 21,
    pledgedUsd: 3110,
    momentum: [30, 34, 33, 41, 48, 55, 62, 74],
    question: "What does growing up in the Cultural Revolution teach you about now?",
    questionVotes: 268,
    reason: "You follow **The Joe Rogan Experience** · **2** people you follow voted",
    friends: friendsFor(2, 2),
    href: nominationHref(SHOWS.jre, SPEAKERS.lily),
  },
  {
    id: "live-saylor-jre",
    kind: "live",
    speaker: SPEAKERS.saylor,
    show: SHOWS.jre,
    status: "open",
    votes: 333,
    votesToday: 8,
    pledgedUsd: 2140,
    momentum: [18, 16, 21, 20, 26, 24, 29, 33],
    question: "Corporate treasuries: conviction, or the biggest margin call in history?",
    questionVotes: 154,
    reason: "You backed **Saylor × JRE** before · **4** people you follow voted",
    friends: friendsFor(1, 4),
    href: nominationHref(SHOWS.jre, SPEAKERS.saylor),
  },
  {
    id: "live-musk-relentless",
    kind: "live",
    speaker: SPEAKERS.musk,
    show: SHOWS.relentless,
    status: "surging",
    votes: 173,
    votesToday: 26,
    pledgedUsd: 1290,
    momentum: [4, 7, 9, 14, 18, 27, 38, 51],
    question: "Six years on — which 2019 predictions were flat wrong?",
    questionVotes: 88,
    reason: "Most-nominated speaker on the platform · **3** people you follow voted",
    friends: friendsFor(3, 3),
    href: nominationHref(SHOWS.relentless, SPEAKERS.musk),
  },
  {
    id: "live-mahindra-wtf",
    kind: "live",
    speaker: SPEAKERS.mahindra,
    show: SHOWS.wtf,
    status: "open",
    votes: 95,
    votesToday: 5,
    pledgedUsd: 640,
    momentum: [9, 11, 10, 13, 15, 14, 18, 21],
    question: "What does Indian product culture get right that the Valley doesn't?",
    questionVotes: 47,
    reason: "Matches your **business** taste · **2** people you follow voted",
    friends: friendsFor(4, 2),
    href: nominationHref(SHOWS.wtf, SPEAKERS.mahindra),
  },
  {
    id: "live-datarepublican-pbd",
    kind: "live",
    speaker: SPEAKERS.dataRepublican,
    show: SHOWS.pbd,
    status: "open",
    votes: 65,
    votesToday: 3,
    pledgedUsd: 410,
    momentum: [6, 8, 7, 11, 12, 15, 14, 18],
    question: "Show the receipts — walk the audience through one dataset live.",
    questionVotes: 31,
    reason: "Matches your **policy** taste · **2** people you follow voted",
    friends: friendsFor(0, 2),
    href: nominationHref(SHOWS.pbd, SPEAKERS.dataRepublican),
  },
  {
    id: "live-baird-lex",
    kind: "live",
    speaker: SPEAKERS.baird,
    show: SHOWS.lex,
    status: "open",
    votes: 33,
    votesToday: 2,
    pledgedUsd: 220,
    momentum: [3, 4, 6, 5, 8, 9, 11, 13],
    question: "Consensus math for people who think they already understand consensus.",
    questionVotes: 19,
    reason: "You follow **Lex Fridman Podcast** · **2** people you follow voted",
    friends: friendsFor(5, 2),
    href: nominationHref(SHOWS.lex, SPEAKERS.baird),
  },
  {
    id: "live-smil-dwarkesh",
    kind: "live",
    speaker: SPEAKERS.smil,
    show: SHOWS.dwarkesh,
    status: "closingIn",
    votes: 25,
    votesToday: 6,
    pledgedUsd: 180,
    momentum: [1, 2, 2, 4, 6, 9, 13, 19],
    question: "Do the energy math on AI datacenters — on the whiteboard.",
    questionVotes: 22,
    reason: "You follow **Vaclav Smil** · **3** people you follow voted",
    friends: friendsFor(2, 3),
    href: nominationHref(SHOWS.dwarkesh, SPEAKERS.smil),
  },
  {
    id: "live-friston-dwarkesh",
    kind: "live",
    speaker: SPEAKERS.friston,
    show: SHOWS.dwarkesh,
    status: "open",
    votes: 22,
    votesToday: 1,
    pledgedUsd: 95,
    momentum: [2, 3, 3, 5, 4, 7, 8, 9],
    question: "Free energy principle vs. the scaling hypothesis — settle it.",
    questionVotes: 17,
    reason: "You follow **Dwarkesh Podcast** · **2** people you follow voted",
    friends: friendsFor(1, 2),
    href: nominationHref(SHOWS.dwarkesh, SPEAKERS.friston),
  },
  {
    id: "live-aoc-theo",
    kind: "live",
    speaker: SPEAKERS.aoc,
    show: SHOWS.theo,
    status: "open",
    votes: 7,
    votesToday: 2,
    pledgedUsd: 45,
    momentum: [0, 1, 1, 2, 2, 3, 5, 7],
    question: "Two hours, no staffers, no talking points. What actually changes?",
    questionVotes: 6,
    reason: "Matches your **politics** taste · **2** people you follow voted",
    friends: friendsFor(3, 2),
    href: nominationHref(SHOWS.theo, SPEAKERS.aoc),
  },
];

/** Pairings that do not exist on the platform. Voting one opens the room. */
const FRESH_PAIRINGS: MatchItem[] = [
  {
    id: "fresh-smil-lex",
    kind: "fresh",
    speaker: SPEAKERS.smil,
    show: SHOWS.lex,
    status: "new",
    votes: 0,
    votesToday: 0,
    pledgedUsd: 0,
    momentum: [0, 0, 0, 0, 0, 0, 0, 0],
    question: "Three hours on why energy transitions take fifty years, not five.",
    reason: "You follow **Vaclav Smil** and **Lex Fridman Podcast** — nobody has paired them",
    friends: friendsFor(4, 3),
  },
  {
    id: "fresh-saylor-pbd",
    kind: "fresh",
    speaker: SPEAKERS.saylor,
    show: SHOWS.pbd,
    status: "new",
    votes: 0,
    votesToday: 0,
    pledgedUsd: 0,
    momentum: [0, 0, 0, 0, 0, 0, 0, 0],
    question: "Corporate treasuries vs. founders' nerve — where does PBD push back?",
    reason: "You backed **Saylor × JRE** · two shows you follow overlap here",
    friends: friendsFor(0, 2),
  },
  {
    id: "fresh-friston-lex",
    kind: "fresh",
    speaker: SPEAKERS.friston,
    show: SHOWS.lex,
    status: "new",
    votes: 0,
    votesToday: 0,
    pledgedUsd: 0,
    momentum: [0, 0, 0, 0, 0, 0, 0, 0],
    question: "The free energy principle, explained without a single equation.",
    reason: "You voted **Friston × Dwarkesh** · adjacent to rooms you've backed",
    friends: friendsFor(2, 2),
  },
  {
    id: "fresh-mahindra-dwarkesh",
    kind: "fresh",
    speaker: SPEAKERS.mahindra,
    show: SHOWS.dwarkesh,
    status: "new",
    votes: 0,
    votesToday: 0,
    pledgedUsd: 0,
    momentum: [0, 0, 0, 0, 0, 0, 0, 0],
    question: "Running a 200,000-person company like a product org.",
    reason: "You follow **Dwarkesh Podcast** · trending in rooms you swipe on",
    friends: friendsFor(5, 3),
  },
  {
    id: "fresh-greta-impaulsive",
    kind: "fresh",
    speaker: SPEAKERS.greta,
    show: SHOWS.impaulsive,
    status: "new",
    votes: 0,
    votesToday: 0,
    pledgedUsd: 0,
    momentum: [0, 0, 0, 0, 0, 0, 0, 0],
    question: "The most uncomfortable room she could walk into. Why go anyway?",
    reason: "Nobody has put these two in a room · **2** people you follow would watch",
    friends: friendsFor(1, 2),
  },
];

export const matchDeckData: MatchItem[] = buildDeck(LIVE_ROOMS, FRESH_PAIRINGS);

/** Right-rail filler: what people you follow are doing in the deck right now. */
export const friendActivity = [
  { id: "a1", name: "Mara", action: "voted Heart × JRE", when: "2m ago" },
  { id: "a2", name: "Devin", action: "went all in on Smil × Dwarkesh", when: "11m ago" },
  { id: "a3", name: "Priya", action: "saved Friston × Lex", when: "24m ago" },
  { id: "a4", name: "Tom", action: "opened Saylor × PBD", when: "1h ago" },
];
