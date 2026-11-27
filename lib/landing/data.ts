/**
 * Last-known-good production fallback, pulled 2026-07-31 from dlogos.xyz public APIs.
 * The signed-out homepage normally receives fresh values from
 * lib/load-delphi-landing.ts; these records keep the page usable when one of
 * those upstream reads is temporarily unavailable.
 * /api/v2/explore/featured-nominations, /api/v2/nominations/hottest,
 * /api/v2/podcasts?sort_by=popularity, /api/v2/podcasts/{id}/episodes-rss, and
 * the Saylor x JRE nomination page SSR payload (topics, questions, comments,
 * tally). Nothing here is invented:
 * every name, face, vote count, topic, question, comment, episode title, date
 * and duration is live prod data. Numbers will drift from prod as votes land.
 */

import type { NominationActivity } from "@/lib/nomination/activityTypes";

export interface Nominee {
  handle: string;
  /** Nominee's profiles.slug — canonical, works for X-less nominees too.
   *  Prefer this over `handle` for URLs and engage/vote targets; null when
   *  the live loader didn't get one back (e.g. static fallback rows). */
  slug?: string | null;
  name: string;
  shortName: string;
  imageUrl: string;
  votes: number;
  showName: string;
  showSlug: string;
  showImageUrl: string;
  /** The podcast's real UUID — needed to vote/fetch comments+topics for this
   *  nomination. Undefined on static fallback rows (no live DB id to give). */
  showId?: string;
  /** The nominee's profiles.id: the key of the card's live counts. Absent on static fallback rows. */
  nomineeProfileId?: string;
  href: string;
  /**
   * The public pledge position, ABSENT when this nomination has none (P6a U2).
   *
   * Two optional scalars rather than a nested object, for g87's reason: a read
   * path that re-assembles a response field by field drops a nested object
   * silently, and the surface then renders empty forever while looking wired.
   * BOTH OR NEITHER (D7) — `PledgeTotalChip` refuses a half pair.
   *
   * Always absent on the static fallback rows in this file: those are a
   * SNAPSHOT, and inventing money on a snapshot is exactly the fabricated-metric
   * class the signal band was built to avoid.
   */
  pledgeTotalCents?: number;
  pledgeBackerCount?: number;
  /** The public boost position — same absent-at-zero, both-or-neither shape. */
  boostTotalCents?: number;
  boostBackerCount?: number;
  /**
   * This nomination's own recent activity, for the card's ticker. OPTIONAL and
   * often absent: the static fallback rows in this file carry none, and a card
   * with none shows a reserved-but-empty line rather than a fabricated pulse.
   * Lives on `Nominee` rather than only on `FeaturedNomination` because the
   * six-card grid is built from `Nominee` rows and renders the same ticker.
   */
  activity?: NominationActivity[];
}

export interface Episode {
  show: string;
  title: string;
  date: string;
  dateLabel: string;
  durationSec: number;
  imageUrl: string;
}

export interface TopicItem {
  title: string;
  votes: number;
  source: "user" | "ai";
  kind: "topic" | "question";
}

export const NOMINEES: Nominee[] = [
  {
    handle: "saylor",
    name: "Michael Saylor",
    shortName: "Michael",
    imageUrl: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
    votes: 333,
    showName: "The Joe Rogan Experience",
    showSlug: "the-joe-rogan-experience-684639a4",
    showImageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/saylor",
  },
  {
    handle: "anandmahindra",
    name: "Anand Mahindra",
    shortName: "Anand",
    imageUrl: "https://pbs.twimg.com/profile_images/1660212046779252737/fwUV5epW.jpg",
    votes: 95,
    showName: "WTF is with Nikhil Kamath",
    showSlug: "wtf-is-with-nikhil-kamath-7a0d3fa2",
    showImageUrl: "https://files.hubhopper.com/podcast/464742/1400x1400/wtf-is-with-nikhil-kamath.jpeg?v=1749706130344399221",
    href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/anandmahindra",
  },
  {
    handle: "vaclavsmil",
    name: "Vaclav Smil",
    shortName: "Vaclav",
    imageUrl: "https://pbs.twimg.com/profile_images/1144926590/vaclav-smil.jpg",
    votes: 25,
    showName: "Dwarkesh Podcast",
    showSlug: "dwarkesh-podcast-417b8c2c",
    showImageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
    href: "/podcasts/dwarkesh-podcast-417b8c2c/guests/vaclavsmil",
  },
  {
    handle: "leemonbaird",
    name: "Leemon Baird",
    shortName: "Leemon",
    imageUrl: "https://pbs.twimg.com/profile_images/914199620556935169/as44o2MI_400x400.jpg",
    votes: 33,
    showName: "Lex Fridman Podcast",
    showSlug: "lex-fridman-podcast-680cae3c",
    showImageUrl: "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
    href: "/podcasts/lex-fridman-podcast-680cae3c/guests/leemonbaird",
  },
  {
    handle: "elonmusk",
    name: "Elon Musk",
    shortName: "Elon",
    imageUrl: "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/speaker-profile-images/elonmusk.webp",
    votes: 175,
    showName: "Relentless",
    showSlug: "relentless-147d8514",
    showImageUrl: "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/38153890/38153890-1756152524931-48ddce309cd09.jpg",
    href: "/podcasts/relentless-147d8514/guests/elonmusk",
  },
  {
    handle: "richardheartwin",
    name: "Richard Heart",
    shortName: "Richard",
    imageUrl: "https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg",
    votes: 1185,
    showName: "The Joe Rogan Experience",
    showSlug: "the-joe-rogan-experience-684639a4",
    showImageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/richardheartwin",
  },
  {
    handle: "datarepublican",
    name: "DataRepublican (small r)",
    shortName: "DataRepublican",
    imageUrl: "https://pbs.twimg.com/profile_images/1807813962236645376/li41KShP.jpg",
    votes: 65,
    showName: "PBD Podcast",
    showSlug: "pbd-podcast-9997d141",
    showImageUrl: "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/7893453/7893453-1741013854606-58d9598ad5825.jpg",
    href: "/podcasts/pbd-podcast-9997d141/guests/datarepublican",
  },
  {
    handle: "karlfristonnews",
    name: "Karl Friston",
    shortName: "Karl",
    imageUrl: "https://pbs.twimg.com/profile_images/1771569544894517248/-kxVW63A.jpg",
    votes: 22,
    showName: "Dwarkesh Podcast",
    showSlug: "dwarkesh-podcast-417b8c2c",
    showImageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
    href: "/podcasts/dwarkesh-podcast-417b8c2c/guests/karlfristonnews",
  },
  {
    handle: "aoc",
    name: "Alexandria Ocasio-Cortez",
    shortName: "Alexandria",
    imageUrl: "https://pbs.twimg.com/profile_images/923274881197895680/AbHcStkl.jpg",
    votes: 7,
    showName: "This Past Weekend w/ Theo Von",
    showSlug: "this-past-weekend-w-theo-von-a03c56f0",
    showImageUrl: "https://megaphone.imgix.net/podcasts/77b32ce4-b2db-11ed-9447-83efd7382a7a/image/image.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/this-past-weekend-w-theo-von-a03c56f0/guests/aoc",
  },
  {
    handle: "robertkennedyjr",
    name: "Robert F. Kennedy Jr",
    shortName: "Robert",
    imageUrl: "https://pbs.twimg.com/profile_images/1665141083624423428/geiQrLwM.jpg",
    votes: 3,
    showName: "Huberman Lab",
    showSlug: "huberman-lab-c20a88e5",
    showImageUrl: "https://megaphone.imgix.net/podcasts/042e6144-725e-11ec-a75d-c38f702aecad/image/ee4f0b7b466ca35620792970d9bce2d2.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/huberman-lab-c20a88e5/guests/robertkennedyjr",
  },
  {
    handle: "lily4liberty",
    name: "Lily Tang Williams",
    shortName: "Lily",
    imageUrl: "https://pbs.twimg.com/profile_images/1908203600603418624/yBZDvBiL.jpg",
    votes: 890,
    showName: "The Joe Rogan Experience",
    showSlug: "the-joe-rogan-experience-684639a4",
    showImageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/lily4liberty",
  },
  {
    handle: "aoc",
    name: "Alexandria Ocasio-Cortez",
    shortName: "Alexandria",
    imageUrl: "https://pbs.twimg.com/profile_images/923274881197895680/AbHcStkl.jpg",
    votes: 7,
    showName: "The Tucker Carlson Show",
    showSlug: "the-tucker-carlson-show-cd0e8b6f",
    showImageUrl: "https://megaphone.imgix.net/podcasts/d49d875e-88b1-11ee-bf49-4fc1a951b0d3/image/ffa3607b1efa2f98145bfc877e1313b9.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/the-tucker-carlson-show-cd0e8b6f/guests/aoc",
  },
  {
    handle: "nickiminaj",
    name: "Nicki Minaj",
    shortName: "Nicki",
    // Avatar 404s upstream at pull time (Twitter rotated it); empty string
    // renders the serif-initials arch placeholder instead of a doomed request.
    imageUrl: "",
    votes: 6,
    showName: "Real Talk with Zuby",
    showSlug: "real-talk-with-zuby-2ada8428",
    showImageUrl: "https://media.redcircle.com/images/2025/5/12/18/901ac81c-4468-4dac-8e7c-72d906535284_9b91-4475-a3ba-e0a916b9a771_1547326373-artwork.jpg",
    href: "/podcasts/real-talk-with-zuby-2ada8428/guests/nickiminaj",
  },
  {
    handle: "zubymusic",
    name: "Zuby",
    shortName: "Zuby",
    imageUrl: "https://pbs.twimg.com/profile_images/1363770757709508608/EBWhpEq0.jpg",
    votes: 1,
    showName: "Chrissie Mayr Podcast",
    showSlug: "chrissie-mayr-podcast-fc7391e2",
    showImageUrl: "https://static.libsyn.com/p/assets/4/2/6/8/426828024eaddb8f/iTunes_artwork.jpg",
    href: "/podcasts/chrissie-mayr-podcast-fc7391e2/guests/zubymusic",
  },
  {
    handle: "gretathunberg",
    name: "Greta Thunberg",
    shortName: "Greta",
    imageUrl: "/faces/greta.jpg",
    votes: 2,
    showName: "Impaulsive with Logan Paul",
    showSlug: "impaulsive-with-logan-paul-965f7049",
    showImageUrl: "https://content.production.cdn.art19.com/images/96/92/c9/9b/9692c99b-6c8b-407b-93ad-13e430743024/e5c4f344d56ffe14a5563db590865bb1257a6f818f37375fcf2fe31e0f6c19c0e7bd3594002a7c703b91e1bed8144e3df4a4657da8e0b299c3b6aa9ebd7d5e87.jpeg",
    href: "/podcasts/impaulsive-with-logan-paul-965f7049/guests/gretathunberg",
  },
  {
    handle: "realchalamet",
    name: "Timothée Chalamet",
    shortName: "Timothée",
    imageUrl: "https://pbs.twimg.com/profile_images/923555760193331201/NrbjpqhG.jpg",
    votes: 2,
    showName: "Armchair Expert with Dax Shepard",
    showSlug: "armchair-expert-with-dax-shepard-07c29e40",
    showImageUrl: "https://content.production.cdn.art19.com/images/d6/39/3e/7c/d6393e7c-2c94-4bf8-ace5-22c075450625/5462340d2d523ce16f25efbd2b425f6ecdbdaa718e8222c7da564ce73eaaeca491e30d8a10cf99e9d351bdb65daad1681b4e54f264672188be0469655bad9155.jpeg",
    href: "/podcasts/armchair-expert-with-dax-shepard-07c29e40/guests/realchalamet",
  },
  // Six more live nominations from /api/v2/nominations/hottest (pulled
  // 2026-08-01) so the wide-viewport wall (16 slots) always has fresh faces.
  // All avatars verified live and >= 400x400 at pull time.
  {
    handle: "gavinnewsom",
    name: "Gavin Newsom",
    shortName: "Gavin",
    imageUrl: "https://pbs.twimg.com/profile_images/1405191782984413184/AJ3ar-ad.jpg",
    votes: 3,
    showName: "The Joe Rogan Experience",
    showSlug: "the-joe-rogan-experience-684639a4",
    showImageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/gavinnewsom",
  },
  {
    handle: "bryan_johnson",
    name: "Bryan Johnson",
    shortName: "Bryan",
    imageUrl: "https://pbs.twimg.com/profile_images/1888004001872101378/jVNJQ-iu.jpg",
    votes: 6,
    showName: "Paul Saladino MD podcast",
    showSlug: "paul-saladino-md-podcast-dcc753e5",
    showImageUrl: "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/35339296/35339296-1690817446624-fc3c676aad673.jpg",
    href: "/podcasts/paul-saladino-md-podcast-dcc753e5/guests/bryan_johnson",
  },
  {
    handle: "danwwang",
    name: "Dan Wang",
    shortName: "Dan",
    imageUrl: "https://pbs.twimg.com/profile_images/1892309422052941824/NcUExJD0.jpg",
    votes: 12,
    showName: "Dwarkesh Podcast",
    showSlug: "dwarkesh-podcast-417b8c2c",
    showImageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
    href: "/podcasts/dwarkesh-podcast-417b8c2c/guests/danwwang",
  },
  {
    handle: "itsdeaann",
    name: "Dean Withers",
    shortName: "Dean",
    imageUrl: "https://pbs.twimg.com/profile_images/1833607015119130624/y8Vm1xTj.jpg",
    votes: 106,
    showName: "The Joe Rogan Experience",
    showSlug: "the-joe-rogan-experience-684639a4",
    showImageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/itsdeaann",
  },
  {
    handle: "thom_wolf",
    name: "Thomas Wolf",
    shortName: "Thomas",
    imageUrl: "https://pbs.twimg.com/profile_images/2068682157451571200/_ZNKM_5E.jpg",
    votes: 12,
    showName: "Critical Thinking - Bug Bounty Podcast",
    showSlug: "critical-thinking-bug-bounty-podcast-5e664348",
    showImageUrl: "https://media.rss.com/ctbbpodcast/20230103_010106_0e65ba1e106bce7039a92b0a1292f84d.jpg",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/thom_wolf",
  },
  {
    handle: "sircalebhammer",
    name: "Caleb Hammer",
    shortName: "Caleb",
    imageUrl: "https://pbs.twimg.com/profile_images/2008939849156337664/HMjQ2_k8.jpg",
    votes: 9,
    showName: "Unsubscribe Podcast",
    showSlug: "unsubscribe-podcast-a3e02b26",
    showImageUrl: "https://megaphone.imgix.net/podcasts/8c71a7ae-ad7d-11ed-8374-0bf4bcdcb553/image/unsub6.png?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/unsubscribe-podcast-a3e02b26/guests/sircalebhammer",
  },
];

export const EPISODES: Episode[] = [
  {
    show: "The Joe Rogan Experience",
    title: "#2533 - Diana Pasulka",
    date: "2026-07-30T17:00:00+00:00",
    dateLabel: "Jul 30, 2026",
    durationSec: 9836,
    imageUrl: "https://megaphone.imgix.net/podcasts/3e41b214-8ba4-11f1-9b3e-6700767b4af0/image/3b34418dc009c084df68d2d39c7be423.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
  },
  {
    show: "The Joe Rogan Experience",
    title: "#2532 - Tim Robbins",
    date: "2026-07-29T17:00:00+00:00",
    dateLabel: "Jul 29, 2026",
    durationSec: 9375,
    imageUrl: "https://megaphone.imgix.net/podcasts/c63dd774-8afa-11f1-813f-4bb63349f062/image/93a87a9f39427ac496d95e97d79f6b67.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
  },
  {
    show: "The Joe Rogan Experience",
    title: "#2531 - Forrest Galante",
    date: "2026-07-28T17:00:00+00:00",
    dateLabel: "Jul 28, 2026",
    durationSec: 10871,
    imageUrl: "https://megaphone.imgix.net/podcasts/bfe7ec64-8a20-11f1-b3c0-37f3fff0fd04/image/89f632b87728755986c0ffebbacbe21d.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
  },
  {
    show: "The Joe Rogan Experience",
    title: "#2530 - Timothy Alberino",
    date: "2026-07-23T17:00:00+00:00",
    dateLabel: "Jul 23, 2026",
    durationSec: 9939,
    imageUrl: "https://megaphone.imgix.net/podcasts/b569ee94-856c-11f1-bb2f-cf7ff131c798/image/9eb56f60d746efad14ad7d23506fd043.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
  },
  {
    show: "Dwarkesh Podcast",
    title: "Adam Brown – A deep but accessible introduction to general relativity",
    date: "2026-07-10T16:23:56+00:00",
    dateLabel: "Jul 10, 2026",
    durationSec: 5904,
    imageUrl: "https://substackcdn.com/feed/podcast/69345/post/206445844/28bd507f0e6d2c4df17b95403744bf35.jpg",
  },
  {
    show: "Dwarkesh Podcast",
    title: "Grant Sanderson – AI and the future of math",
    date: "2026-06-30T15:53:19+00:00",
    dateLabel: "Jun 30, 2026",
    durationSec: 5619,
    imageUrl: "https://substackcdn.com/feed/podcast/69345/post/204275916/607ee1c43e58194867668248c0c77604.jpg",
  },
  {
    show: "Dwarkesh Podcast",
    title: "Ada Palmer – Machiavelli is the most misunderstood thinker of all time",
    date: "2026-06-16T17:27:51+00:00",
    dateLabel: "Jun 16, 2026",
    durationSec: 7700,
    imageUrl: "https://substackcdn.com/feed/podcast/69345/post/202271948/85cd22d13d7605cb23c5e4d846150995.jpg",
  },
  {
    show: "Dwarkesh Podcast",
    title: "Alex Imas and Phil Trammell – What remains scarce after AGI?",
    date: "2026-06-04T16:14:49+00:00",
    dateLabel: "Jun 4, 2026",
    durationSec: 4568,
    imageUrl: "https://substackcdn.com/feed/podcast/69345/post/200613353/f247797b409bbbdab84447bba9bef32e.jpg",
  },
];

export const SAYLOR_TOPICS: TopicItem[] = [
  { title: "the future of the Bitcoin mining sector", votes: 1, source: "user", kind: "topic" },
  { title: "Bitcoin price action in 2026", votes: 1, source: "user", kind: "topic" },
  { title: "Strategy's $1 billion Bitcoin purchase and $21 million price prediction", votes: 0, source: "ai", kind: "topic" },
  { title: "Debate over Bitcoin's four-year cycle and its future", votes: 0, source: "ai", kind: "topic" },
  { title: "Bitcoin's price surge to $75,000 amid geopolitical tensions", votes: 0, source: "ai", kind: "topic" },
  { title: "Given MicroStrategy is heavily leveraged on Bitcoin options, what does Saylor make of reports that current market conditions might trigger a death spiral?", votes: 3, source: "user", kind: "question" },
  { title: "What data would change your mind about Bitcoin?", votes: 1, source: "user", kind: "question" },
  { title: "Can you elaborate on your vision for Bitcoin's role in the global financial system over the next decade?", votes: 0, source: "ai", kind: "question" },
  { title: "How do you respond to critics who question Strategy's Bitcoin acquisition strategy?", votes: 0, source: "ai", kind: "question" },
  { title: "What are your thoughts on the potential impact of quantum computing on Bitcoin's security?", votes: 0, source: "ai", kind: "question" },
];

export const SAYLOR_COMMENTS: { name: string; comment: string }[] = [
  { name: "ankit", comment: "would love to see it" },
  { name: "Sufyan", comment: "Michael saylor is an expert on bitcoin i would like to hear from from." },
  { name: "Steven", comment: "i love michael saylor" },
];

export interface WallShow {
  /** The podcast's id: the key of a row's live counts. Absent on static fallback rows. */
  id?: string;
  name: string;
  slug: string;
  imageUrl: string;
  /** Every nomination open on this show (prod totals, pulled 2026-08-03). */
  nominations: number;
  /** Signatures across all of them. Votes and signatures are the same row. */
  votes: number;
}

/**
 * Shows for the hero wall. The wall mixes these in with the nominee portraits,
 * so it reads as demand on both sides of the pairing: who people want, and
 * which rooms they want them in. Both figures are whole-catalogue totals from
 * /api/v2/podcasts/{id}/nominations, not the slice this page happens to show.
 */
export const WALL_SHOWS: WallShow[] = [
  {
    name: "The Joe Rogan Experience",
    slug: "the-joe-rogan-experience-684639a4",
    imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    nominations: 218,
    votes: 3100,
  },
  {
    name: "Dwarkesh Podcast",
    slug: "dwarkesh-podcast-417b8c2c",
    imageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
    nominations: 345,
    votes: 706,
  },
  {
    name: "WOODY FM",
    slug: "woody-fm-1f8985fd",
    imageUrl: "https://d3wo5wojvuv7l.cloudfront.net/t_rss_itunes_square_1400/images.spreaker.com/original/1dd6441c8b9e2837ad3d35a28f3056cd.jpg",
    nominations: 53,
    votes: 485,
  },
  {
    name: "Unsubscribe Podcast",
    slug: "unsubscribe-podcast-a3e02b26",
    imageUrl: "https://megaphone.imgix.net/podcasts/8c71a7ae-ad7d-11ed-8374-0bf4bcdcb553/image/unsub6.png?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    nominations: 224,
    votes: 346,
  },
  {
    name: "Lex Fridman Podcast",
    slug: "lex-fridman-podcast-680cae3c",
    imageUrl: "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
    nominations: 154,
    votes: 254,
  },
  {
    name: "Keeping It Real with Jillian Michaels",
    slug: "keeping-it-real-with-jillian-michaels-f6b68f54",
    imageUrl: "https://megaphone.imgix.net/podcasts/acc2c4fa-4d56-11ef-8ae3-af8ad08b0c93/image/60fd586e7b6855f70e6feada40c8de9e.jpeg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    nominations: 72,
    votes: 234,
  },
  {
    name: "Relentless",
    slug: "relentless-147d8514",
    imageUrl: "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/38153890/38153890-1756152524931-48ddce309cd09.jpg",
    nominations: 15,
    votes: 197,
  },
  {
    name: "Lenny's Podcast: Product | Career | Growth",
    slug: "lenny-s-podcast-product-career-growth-200b77c7",
    imageUrl: "https://substackcdn.com/feed/podcast/10845/6f98962f26f1b886bac3a845bb7ee00b.jpg",
    nominations: 104,
    votes: 165,
  },
  {
    name: "WTF is with Nikhil Kamath",
    slug: "wtf-is-with-nikhil-kamath-7a0d3fa2",
    imageUrl: "https://files.hubhopper.com/podcast/464742/1400x1400/wtf-is-with-nikhil-kamath.jpeg?v=1749706130344399221",
    nominations: 15,
    votes: 155,
  },
  {
    name: "Painkiller Already",
    slug: "painkiller-already-8ff43d09",
    imageUrl: "https://pbcdn1.podbean.com/imglogo/image-logo/252620/PKALogoNew.jpg",
    nominations: 66,
    votes: 147,
  },
  {
    name: "Real Talk with Zuby",
    slug: "real-talk-with-zuby-2ada8428",
    imageUrl: "https://media.redcircle.com/images/2025/5/12/18/901ac81c-4468-4dac-8e7c-72d906535284_9b91-4475-a3ba-e0a916b9a771_1547326373-artwork.jpg",
    nominations: 86,
    votes: 126,
  },
  {
    name: "The Tucker Carlson Show",
    slug: "the-tucker-carlson-show-cd0e8b6f",
    imageUrl: "https://megaphone.imgix.net/podcasts/d49d875e-88b1-11ee-bf49-4fc1a951b0d3/image/ffa3607b1efa2f98145bfc877e1313b9.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    nominations: 23,
    votes: 96,
  },
  {
    name: "PBD Podcast",
    slug: "pbd-podcast-9997d141",
    imageUrl: "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/7893453/7893453-1741013854606-58d9598ad5825.jpg",
    nominations: 24,
    votes: 91,
  },
  {
    name: "This Past Weekend w/ Theo Von",
    slug: "this-past-weekend-w-theo-von-a03c56f0",
    imageUrl: "https://megaphone.imgix.net/podcasts/77b32ce4-b2db-11ed-9447-83efd7382a7a/image/image.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    nominations: 41,
    votes: 67,
  },
  {
    name: "Chrissie Mayr Podcast",
    slug: "chrissie-mayr-podcast-fc7391e2",
    imageUrl: "https://static.libsyn.com/p/assets/4/2/6/8/426828024eaddb8f/iTunes_artwork.jpg",
    nominations: 38,
    votes: 43,
  },
];

/**
 * The show shown on the "Who it's for" Podcasters tab. Real prod row
 * (GET /api/v2/podcasts?search=modern wisdom, pulled 2026-08-03):
 * id 6c588857-c2bf-4ad6-b6b9-26a6ab02a666.
 *
 * Its own counts are deliberately NOT rendered. Modern Wisdom carries 4
 * nominations and 6 votes in prod today, and a single-digit figure under a
 * panel arguing that an audience can book a guest is anti-proof — it argues
 * the opposite. The tab's footnote states a catalogue-level fact instead, and
 * that figure is the same 3,381 the signal band shows, from one source.
 */
export const USE_CASE_SHOW = {
  name: "Modern Wisdom",
  slug: "modern-wisdom-5552fbe3",
  imageUrl:
    "https://megaphone.imgix.net/podcasts/a62f84c0-f8b6-11ed-a4fc-fb9e7841d45b/image/76ed638554a4be965517200d1cd5f30d.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
};

export interface OrbitSpeaker {
  name: string;
  imageUrl: string;
  votes: number;
  href: string;
}

export interface OrbitPod {
  name: string;
  slug: string;
  imageUrl: string;
  nominations: number;
  votes: number;
  /** Its most-backed nominees, in vote order (prod, pulled 2026-08-03). */
  speakers: OrbitSpeaker[];
  /**
   * What fans have filed against this show, for the orbit's chips. The Joe
   * Rogan Experience entries are REAL rows from GET /api/v2/topics (pulled
   * 2026-08-03). The other three shows have no user-filed topics in prod yet,
   * so theirs are ILLUSTRATIVE — written to be plausible for that show, and
   * marked here rather than passed off as real, since the rest of this file is
   * live data.
   */
  board: { kind: "topic" | "question"; label: string; real: boolean }[];
}

/**
 * The orbit carousel: one show at a time in the centre, its own most-backed
 * nominees riding the rings. Cycling through shows is the point, a single
 * podcast would read as a case study rather than a market.
 */
export const ORBIT_PODS: OrbitPod[] = [
  {
    name: "The Joe Rogan Experience",
    slug: "the-joe-rogan-experience-684639a4",
    imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    nominations: 218,
    votes: 3100,
    speakers: [
      {
        name: "Richard Heart",
        imageUrl: "https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg",
        votes: 1185,
        href: "/podcasts/the-joe-rogan-experience-684639a4/guests/richard-heart-7b4556",
      },
      {
        name: "Lily Tang Williams",
        imageUrl: "https://pbs.twimg.com/profile_images/1908203600603418624/yBZDvBiL.jpg",
        votes: 890,
        href: "/podcasts/the-joe-rogan-experience-684639a4/guests/lily-tang-williams-ab3e19",
      },
      {
        name: "Michael Saylor",
        imageUrl: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
        votes: 333,
        href: "/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-cedb7d",
      },
      {
        name: "Dean Withers",
        imageUrl: "https://pbs.twimg.com/profile_images/1833607015119130624/y8Vm1xTj.jpg",
        votes: 106,
        href: "/podcasts/the-joe-rogan-experience-684639a4/guests/dean-withers-b8f322",
      },
    ],
    board: [
      { kind: "topic", label: "Bitcoin price action in 2026", real: true },
      { kind: "question", label: "What data would change your mind?", real: true },
    ],
  },
  {
    name: "Dwarkesh Podcast",
    slug: "dwarkesh-podcast-417b8c2c",
    imageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
    nominations: 345,
    votes: 706,
    speakers: [
      {
        name: "Vaclav Smil",
        imageUrl: "https://pbs.twimg.com/profile_images/1144926590/vaclav-smil.jpg",
        votes: 25,
        href: "/podcasts/dwarkesh-podcast-417b8c2c/guests/vaclav-smil-1103b5",
      },
      {
        name: "Karl Friston",
        imageUrl: "https://pbs.twimg.com/profile_images/1771569544894517248/-kxVW63A.jpg",
        votes: 22,
        href: "/podcasts/dwarkesh-podcast-417b8c2c/guests/karl-friston-dc6a67",
      },
      {
        name: "Steven Byrnes",
        imageUrl: "https://pbs.twimg.com/profile_images/1406958863325220867/6vmGuZiR.jpg",
        votes: 16,
        href: "/podcasts/dwarkesh-podcast-417b8c2c/guests/steven-byrnes-109203",
      },
      {
        name: "Casey Handmer",
        imageUrl: "https://pbs.twimg.com/profile_images/1958568033091559427/VKofxDMD.jpg",
        votes: 16,
        href: "/podcasts/dwarkesh-podcast-417b8c2c/guests/casey-handmer-a21da1",
      },
    ],
    board: [
      { kind: "topic", label: "What scaling buys us after 2027", real: false },
      { kind: "question", label: "Which bottleneck binds first?", real: false },
    ],
  },
  {
    name: "Lex Fridman Podcast",
    slug: "lex-fridman-podcast-680cae3c",
    imageUrl: "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
    nominations: 154,
    votes: 254,
    speakers: [
      {
        name: "Leemon Baird",
        imageUrl: "https://pbs.twimg.com/profile_images/914199620556935169/as44o2MI_400x400.jpg",
        votes: 33,
        href: "/podcasts/lex-fridman-podcast-680cae3c/guests/leemon-baird-62d4b6",
      },
      {
        name: "Beff (e/acc)",
        imageUrl: "https://pbs.twimg.com/profile_images/2005482858975023104/s9wmB9qT.jpg",
        votes: 20,
        href: "/podcasts/lex-fridman-podcast-680cae3c/guests/beff-e-acc-e5f10e",
      },
      {
        name: "Richard Heart",
        imageUrl: "https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg",
        votes: 12,
        href: "/podcasts/lex-fridman-podcast-680cae3c/guests/richard-heart-7b4556",
      },
    ],
    board: [
      { kind: "topic", label: "Consensus without trust", real: false },
      { kind: "question", label: "What would change your mind?", real: false },
    ],
  },
  {
    name: "WTF is with Nikhil Kamath",
    slug: "wtf-is-with-nikhil-kamath-7a0d3fa2",
    imageUrl: "https://files.hubhopper.com/podcast/464742/1400x1400/wtf-is-with-nikhil-kamath.jpeg?v=1749706130344399221",
    nominations: 15,
    votes: 155,
    speakers: [
      {
        name: "Anand Mahindra",
        imageUrl: "https://pbs.twimg.com/profile_images/1660212046779252737/fwUV5epW.jpg",
        votes: 95,
        href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/anand-mahindra-eeb25c",
      },
      {
        name: "Michael Saylor",
        imageUrl: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
        votes: 29,
        href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/michael-saylor-cedb7d",
      },
      {
        name: "Warren Buffett",
        imageUrl: "https://pbs.twimg.com/profile_images/3599636117/8468a03db84ec4211c3efeba18ac3925.png",
        votes: 8,
        href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/warren-buffett-df8244",
      },
      {
        name: "Drizzy",
        imageUrl: "https://pbs.twimg.com/profile_images/563843814725402624/Vb8k670S.png",
        votes: 4,
        href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/drizzy-8cf229",
      },
    ],
    board: [
      { kind: "topic", label: "Building in India after 2030", real: false },
      { kind: "question", label: "What would you back today?", real: false },
    ],
  },
];

export interface RelatedItem {
  name: string;
  imageUrl: string;
  votes: number;
  href: string;
}

/**
 * What a card reveals on hover: a show shows the people its audience is asking
 * for, a person shows the rooms they have been named for. Both are real prod
 * nominations (pulled 2026-08-03), keyed by show slug and by nominee handle.
 */
export const SHOW_TOP_SPEAKERS: Record<string, RelatedItem[]> = {
  "the-joe-rogan-experience-684639a4": [
    {
      name: "Richard Heart",
      imageUrl: "https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg",
      votes: 1185,
      href: "/podcasts/the-joe-rogan-experience-684639a4/guests/richard-heart-7b4556",
    },
    {
      name: "Lily Tang Williams",
      imageUrl: "https://pbs.twimg.com/profile_images/1908203600603418624/yBZDvBiL.jpg",
      votes: 890,
      href: "/podcasts/the-joe-rogan-experience-684639a4/guests/lily-tang-williams-ab3e19",
    },
    {
      name: "Michael Saylor",
      imageUrl: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
      votes: 333,
      href: "/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-cedb7d",
    },
  ],
  "dwarkesh-podcast-417b8c2c": [
    {
      name: "Vaclav Smil",
      imageUrl: "https://pbs.twimg.com/profile_images/1144926590/vaclav-smil.jpg",
      votes: 25,
      href: "/podcasts/dwarkesh-podcast-417b8c2c/guests/vaclav-smil-1103b5",
    },
    {
      name: "Karl Friston",
      imageUrl: "https://pbs.twimg.com/profile_images/1771569544894517248/-kxVW63A.jpg",
      votes: 22,
      href: "/podcasts/dwarkesh-podcast-417b8c2c/guests/karl-friston-dc6a67",
    },
    {
      name: "Steven Byrnes",
      imageUrl: "https://pbs.twimg.com/profile_images/1406958863325220867/6vmGuZiR.jpg",
      votes: 16,
      href: "/podcasts/dwarkesh-podcast-417b8c2c/guests/steven-byrnes-109203",
    },
  ],
  "woody-fm-1f8985fd": [
    {
      name: "JWR None",
      imageUrl: "https://pbs.twimg.com/profile_images/1933046491817631744/mSDnP6-y.jpg",
      votes: 51,
      href: "/podcasts/woody-fm-1f8985fd/guests/jwr-7962ca",
    },
    {
      name: "Gawin Caskey",
      imageUrl: "https://pbs.twimg.com/profile_images/1912500004880576512/y-2d-vC2.jpg",
      votes: 51,
      href: "/podcasts/woody-fm-1f8985fd/guests/gawin-caskey-97ad5c",
    },
    {
      name: "phuwintang None",
      imageUrl: "https://pbs.twimg.com/profile_images/2016483757255979009/62VcRG4s.jpg",
      votes: 50,
      href: "/podcasts/woody-fm-1f8985fd/guests/phuwintang-c54108",
    },
  ],
  "unsubscribe-podcast-a3e02b26": [
    {
      name: "Kirsche 🥥 🧁",
      imageUrl: "https://pbs.twimg.com/profile_images/1744180705230278656/cqlYMK5G.jpg",
      votes: 20,
      href: "/podcasts/unsubscribe-podcast-a3e02b26/guests/kirsche-4ca730",
    },
    {
      name: "Zack",
      imageUrl: "https://pbs.twimg.com/profile_images/804591156491419649/BnUUh5KE.jpg",
      votes: 11,
      href: "/podcasts/unsubscribe-podcast-a3e02b26/guests/zack-c8138c",
    },
    {
      name: "Caleb Hammer",
      imageUrl: "https://pbs.twimg.com/profile_images/2008939849156337664/HMjQ2_k8.jpg",
      votes: 9,
      href: "/podcasts/unsubscribe-podcast-a3e02b26/guests/caleb-hammer-71bddc",
    },
  ],
  "lex-fridman-podcast-680cae3c": [
    {
      name: "Leemon Baird",
      imageUrl: "https://pbs.twimg.com/profile_images/914199620556935169/as44o2MI_400x400.jpg",
      votes: 33,
      href: "/podcasts/lex-fridman-podcast-680cae3c/guests/leemon-baird-62d4b6",
    },
    {
      name: "Beff (e/acc)",
      imageUrl: "https://pbs.twimg.com/profile_images/2005482858975023104/s9wmB9qT.jpg",
      votes: 20,
      href: "/podcasts/lex-fridman-podcast-680cae3c/guests/beff-e-acc-e5f10e",
    },
    {
      name: "Richard Heart",
      imageUrl: "https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg",
      votes: 12,
      href: "/podcasts/lex-fridman-podcast-680cae3c/guests/richard-heart-7b4556",
    },
  ],
  "keeping-it-real-with-jillian-michaels-f6b68f54": [
    {
      name: "Tim Ballard",
      imageUrl: "https://pbs.twimg.com/profile_images/1534727047267831808/RegoZsVP.jpg",
      votes: 24,
      href: "/podcasts/keeping-it-real-with-jillian-michaels-f6b68f54/guests/tim-ballard-cdf6b5",
    },
    {
      name: "James O'Keefe",
      imageUrl: "https://pbs.twimg.com/profile_images/1703638090152071168/CfAzpFVN.jpg",
      votes: 20,
      href: "/podcasts/keeping-it-real-with-jillian-michaels-f6b68f54/guests/james-o-keefe-782268",
    },
    {
      name: "Ben Bergquam - Real America’s Voice (RAV-TV) News",
      imageUrl: "https://pbs.twimg.com/profile_images/1975029594232115200/tRw-UbLa.jpg",
      votes: 16,
      href: "/podcasts/keeping-it-real-with-jillian-michaels-f6b68f54/guests/ben-bergquam-real-america-s-voice-rav-tv-news-b1469a",
    },
  ],
  "relentless-147d8514": [
    {
      name: "Elon Musk",
      imageUrl: "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/speaker-profile-images/elonmusk.webp",
      votes: 175,
      href: "/podcasts/relentless-147d8514/guests/elon-musk-b8f012",
    },
    {
      name: "Packy McCormick",
      imageUrl: "https://pbs.twimg.com/profile_images/1674112444535324674/k6dYglK9.jpg",
      votes: 5,
      href: "/podcasts/relentless-147d8514/guests/packy-mccormick-b03f8a",
    },
    {
      name: "E Froh",
      imageUrl: "https://pbs.twimg.com/profile_images/1790055453621391360/j7y9gCoG.jpg",
      votes: 3,
      href: "/podcasts/relentless-147d8514/guests/e-froh-8a1f6c",
    },
  ],
  "lenny-s-podcast-product-career-growth-200b77c7": [
    {
      name: "Anuj Rathi",
      imageUrl: "https://pbs.twimg.com/profile_images/844265252304764928/q-VWr7ad.jpg",
      votes: 13,
      href: "/podcasts/lenny-s-podcast-product-career-growth-200b77c7/guests/anuj-rathi-50525c",
    },
    {
      name: "Kunal Shah",
      imageUrl: "https://pbs.twimg.com/profile_images/1190747917998546944/D3U5FNa7.jpg",
      votes: 12,
      href: "/podcasts/lenny-s-podcast-product-career-growth-200b77c7/guests/kunal-shah-4efed5",
    },
    {
      name: "Brijesh Bharadwaj",
      imageUrl: "https://pbs.twimg.com/profile_images/1913527028218777600/AWXfe_WQ.jpg",
      votes: 7,
      href: "/podcasts/lenny-s-podcast-product-career-growth-200b77c7/guests/brijesh-bharadwaj-0c1077",
    },
  ],
  "wtf-is-with-nikhil-kamath-7a0d3fa2": [
    {
      name: "Anand Mahindra",
      imageUrl: "https://pbs.twimg.com/profile_images/1660212046779252737/fwUV5epW.jpg",
      votes: 95,
      href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/anand-mahindra-eeb25c",
    },
    {
      name: "Michael Saylor",
      imageUrl: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
      votes: 29,
      href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/michael-saylor-cedb7d",
    },
    {
      name: "Warren Buffett",
      imageUrl: "https://pbs.twimg.com/profile_images/3599636117/8468a03db84ec4211c3efeba18ac3925.png",
      votes: 8,
      href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/warren-buffett-df8244",
    },
  ],
  "painkiller-already-8ff43d09": [
    {
      name: "Anthony Cumia",
      imageUrl: "https://pbs.twimg.com/profile_images/712839804942204928/qnCGVmwB.jpg",
      votes: 12,
      href: "/podcasts/painkiller-already-8ff43d09/guests/anthony-cumia-4e41f2",
    },
    {
      name: "Count Dankula",
      imageUrl: "https://pbs.twimg.com/profile_images/1924815957672747008/34vPvaaf.jpg",
      votes: 9,
      href: "/podcasts/painkiller-already-8ff43d09/guests/count-dankula-671321",
    },
    {
      name: "TUCKER None",
      imageUrl: "https://pbs.twimg.com/profile_images/1280537256227266560/IEbbF8Gg.jpg",
      votes: 8,
      href: "/podcasts/painkiller-already-8ff43d09/guests/tucker-632ac9",
    },
  ],
  "real-talk-with-zuby-2ada8428": [
    {
      name: "Michael Saylor",
      imageUrl: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
      votes: 11,
      href: "/podcasts/real-talk-with-zuby-2ada8428/guests/michael-saylor-cedb7d",
    },
    {
      name: "Nicki Minaj",
      imageUrl: "https://pbs.twimg.com/profile_images/1717601605833695232/tmJ6cbTv.jpg",
      votes: 6,
      href: "/podcasts/real-talk-with-zuby-2ada8428/guests/nicki-minaj-aac097",
    },
    {
      name: "Thomas Massie",
      imageUrl: "https://pbs.twimg.com/profile_images/1899401226158039040/SmC-Bb8i_400x400.jpg",
      votes: 6,
      href: "/podcasts/real-talk-with-zuby-2ada8428/guests/thomas-massie-c69cab",
    },
  ],
  "the-tucker-carlson-show-cd0e8b6f": [
    {
      name: "Richard Heart",
      imageUrl: "https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg",
      votes: 49,
      href: "/podcasts/the-tucker-carlson-show-cd0e8b6f/guests/richard-heart-7b4556",
    },
    {
      name: "Joe Rogan",
      imageUrl: "https://pbs.twimg.com/profile_images/552307347851210752/vrXDcTFC.jpeg",
      votes: 12,
      href: "/podcasts/the-tucker-carlson-show-cd0e8b6f/guests/joe-rogan-960499",
    },
    {
      name: "Alexandria Ocasio-Cortez",
      imageUrl: "https://pbs.twimg.com/profile_images/923274881197895680/AbHcStkl.jpg",
      votes: 7,
      href: "/podcasts/the-tucker-carlson-show-cd0e8b6f/guests/alexandria-ocasio-cortez-6f5e39",
    },
  ],
  "pbd-podcast-9997d141": [
    {
      name: "DataRepublican (small r)",
      imageUrl: "https://pbs.twimg.com/profile_images/1807813962236645376/li41KShP.jpg",
      votes: 65,
      href: "/podcasts/pbd-podcast-9997d141/guests/datarepublican-small-r-1e8945",
    },
    {
      name: "Nate Friedman",
      imageUrl: "https://pbs.twimg.com/profile_images/1761021511446441984/ynJykdRN.jpg",
      votes: 4,
      href: "/podcasts/pbd-podcast-9997d141/guests/nate-friedman-409872",
    },
    {
      name: "Dom Lucre | Breaker of Narratives",
      imageUrl: "https://pbs.twimg.com/profile_images/1997374530206003200/6NCXjZo7.jpg",
      votes: 1,
      href: "/podcasts/pbd-podcast-9997d141/guests/dom-lucre-breaker-of-narratives-4a9a38",
    },
  ],
  "this-past-weekend-w-theo-von-a03c56f0": [
    {
      name: "Joe Rogan",
      imageUrl: "https://pbs.twimg.com/profile_images/552307347851210752/vrXDcTFC.jpeg",
      votes: 15,
      href: "/podcasts/this-past-weekend-w-theo-von-a03c56f0/guests/joe-rogan-960499",
    },
    {
      name: "Alexandria Ocasio-Cortez",
      imageUrl: "https://pbs.twimg.com/profile_images/923274881197895680/AbHcStkl.jpg",
      votes: 7,
      href: "/podcasts/this-past-weekend-w-theo-von-a03c56f0/guests/alexandria-ocasio-cortez-6f5e39",
    },
    {
      name: "David Chappelle",
      imageUrl: "https://pbs.twimg.com/profile_images/1914494250/image.jpg",
      votes: 4,
      href: "/podcasts/this-past-weekend-w-theo-von-a03c56f0/guests/david-chappelle-569d0c",
    },
  ],
  "chrissie-mayr-podcast-fc7391e2": [
    {
      name: "Jon Del Arroz | Pop Culture & Gaming 🎮",
      imageUrl: "https://pbs.twimg.com/profile_images/1860338708949725184/LAq6hUoB.jpg",
      votes: 4,
      href: "/podcasts/chrissie-mayr-podcast-fc7391e2/guests/jon-del-arroz-pop-culture-gaming-d77df3",
    },
    {
      name: "Carl Benjamin 🏴󠁧󠁢󠁥󠁮󠁧󠁿",
      imageUrl: "https://pbs.twimg.com/profile_images/1817533402595172352/Nv9wdZue.jpg",
      votes: 2,
      href: "/podcasts/chrissie-mayr-podcast-fc7391e2/guests/carl-benjamin-139977",
    },
    {
      name: "KATY PERRY",
      imageUrl: "https://pbs.twimg.com/profile_images/1883872265449902080/BibrzbYp.jpg",
      votes: 2,
      href: "/podcasts/chrissie-mayr-podcast-fc7391e2/guests/katy-perry-9e694a",
    },
  ],
};

export const SPEAKER_TOP_SHOWS: Record<string, RelatedItem[]> = {
  "saylor": [
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 333,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
    {
      name: "WTF is with Nikhil Kamath",
      imageUrl: "https://files.hubhopper.com/podcast/464742/1400x1400/wtf-is-with-nikhil-kamath.jpeg?v=1749706130344399221",
      votes: 29,
      href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2",
    },
    {
      name: "Dwarkesh Podcast",
      imageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
      votes: 16,
      href: "/podcasts/dwarkesh-podcast-417b8c2c",
    },
  ],
  "anandmahindra": [
    {
      name: "WTF is with Nikhil Kamath",
      imageUrl: "https://files.hubhopper.com/podcast/464742/1400x1400/wtf-is-with-nikhil-kamath.jpeg?v=1749706130344399221",
      votes: 95,
      href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2",
    },
  ],
  "vaclavsmil": [
    {
      name: "Dwarkesh Podcast",
      imageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
      votes: 25,
      href: "/podcasts/dwarkesh-podcast-417b8c2c",
    },
  ],
  "leemonbaird": [
    {
      name: "Lex Fridman Podcast",
      imageUrl: "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
      votes: 33,
      href: "/podcasts/lex-fridman-podcast-680cae3c",
    },
  ],
  "elonmusk": [
    {
      name: "Relentless",
      imageUrl: "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/38153890/38153890-1756152524931-48ddce309cd09.jpg",
      votes: 175,
      href: "/podcasts/relentless-147d8514",
    },
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 5,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
    {
      name: "Dwarkesh Podcast",
      imageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
      votes: 4,
      href: "/podcasts/dwarkesh-podcast-417b8c2c",
    },
  ],
  "richardheartwin": [
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 1185,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
    {
      name: "The Tucker Carlson Show",
      imageUrl: "https://megaphone.imgix.net/podcasts/d49d875e-88b1-11ee-bf49-4fc1a951b0d3/image/ffa3607b1efa2f98145bfc877e1313b9.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 49,
      href: "/podcasts/the-tucker-carlson-show-cd0e8b6f",
    },
    {
      name: "Lex Fridman Podcast",
      imageUrl: "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
      votes: 12,
      href: "/podcasts/lex-fridman-podcast-680cae3c",
    },
  ],
  "datarepublican": [
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 86,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
    {
      name: "PBD Podcast",
      imageUrl: "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/7893453/7893453-1741013854606-58d9598ad5825.jpg",
      votes: 65,
      href: "/podcasts/pbd-podcast-9997d141",
    },
    {
      name: "Unsubscribe Podcast",
      imageUrl: "https://megaphone.imgix.net/podcasts/8c71a7ae-ad7d-11ed-8374-0bf4bcdcb553/image/unsub6.png?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 2,
      href: "/podcasts/unsubscribe-podcast-a3e02b26",
    },
  ],
  "karlfristonnews": [
    {
      name: "Dwarkesh Podcast",
      imageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
      votes: 22,
      href: "/podcasts/dwarkesh-podcast-417b8c2c",
    },
    {
      name: "The Tucker Carlson Show",
      imageUrl: "https://megaphone.imgix.net/podcasts/d49d875e-88b1-11ee-bf49-4fc1a951b0d3/image/ffa3607b1efa2f98145bfc877e1313b9.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 2,
      href: "/podcasts/the-tucker-carlson-show-cd0e8b6f",
    },
  ],
  "aoc": [
    {
      name: "The Tucker Carlson Show",
      imageUrl: "https://megaphone.imgix.net/podcasts/d49d875e-88b1-11ee-bf49-4fc1a951b0d3/image/ffa3607b1efa2f98145bfc877e1313b9.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 7,
      href: "/podcasts/the-tucker-carlson-show-cd0e8b6f",
    },
    {
      name: "This Past Weekend w/ Theo Von",
      imageUrl: "https://megaphone.imgix.net/podcasts/77b32ce4-b2db-11ed-9447-83efd7382a7a/image/image.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 7,
      href: "/podcasts/this-past-weekend-w-theo-von-a03c56f0",
    },
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 1,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
  ],
  "robertkennedyjr": [
    {
      name: "Huberman Lab",
      imageUrl: "https://megaphone.imgix.net/podcasts/042e6144-725e-11ec-a75d-c38f702aecad/image/ee4f0b7b466ca35620792970d9bce2d2.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 3,
      href: "/podcasts/huberman-lab-c20a88e5",
    },
    {
      name: "The Tucker Carlson Show",
      imageUrl: "https://megaphone.imgix.net/podcasts/d49d875e-88b1-11ee-bf49-4fc1a951b0d3/image/ffa3607b1efa2f98145bfc877e1313b9.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 2,
      href: "/podcasts/the-tucker-carlson-show-cd0e8b6f",
    },
    {
      name: "Unsubscribe Podcast",
      imageUrl: "https://megaphone.imgix.net/podcasts/8c71a7ae-ad7d-11ed-8374-0bf4bcdcb553/image/unsub6.png?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 1,
      href: "/podcasts/unsubscribe-podcast-a3e02b26",
    },
  ],
  "lily4liberty": [
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 890,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
    {
      name: "Real Talk with Zuby",
      imageUrl: "https://media.redcircle.com/images/2025/5/12/18/901ac81c-4468-4dac-8e7c-72d906535284_9b91-4475-a3ba-e0a916b9a771_1547326373-artwork.jpg",
      votes: 1,
      href: "/podcasts/real-talk-with-zuby-2ada8428",
    },
  ],
  "nickiminaj": [
    {
      name: "Real Talk with Zuby",
      imageUrl: "https://media.redcircle.com/images/2025/5/12/18/901ac81c-4468-4dac-8e7c-72d906535284_9b91-4475-a3ba-e0a916b9a771_1547326373-artwork.jpg",
      votes: 6,
      href: "/podcasts/real-talk-with-zuby-2ada8428",
    },
  ],
  "zubymusic": [
    {
      name: "Chrissie Mayr Podcast",
      imageUrl: "https://static.libsyn.com/p/assets/4/2/6/8/426828024eaddb8f/iTunes_artwork.jpg",
      votes: 1,
      href: "/podcasts/chrissie-mayr-podcast-fc7391e2",
    },
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 1,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 1,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
  ],
  "gretathunberg": [
    {
      name: "Impaulsive with Logan Paul",
      imageUrl: "https://content.production.cdn.art19.com/images/96/92/c9/9b/9692c99b-6c8b-407b-93ad-13e430743024/e5c4f344d56ffe14a5563db590865bb1257a6f818f37375fcf2fe31e0f6c19c0e7bd3594002a7c703b91e1bed8144e3df4a4657da8e0b299c3b6aa9ebd7d5e87.jpeg",
      votes: 2,
      href: "/podcasts/impaulsive-with-logan-paul-965f7049",
    },
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 1,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
  ],
  "realchalamet": [
    {
      name: "Armchair Expert with Dax Shepard",
      imageUrl: "https://content.production.cdn.art19.com/images/d6/39/3e/7c/d6393e7c-2c94-4bf8-ace5-22c075450625/5462340d2d523ce16f25efbd2b425f6ecdbdaa718e8222c7da564ce73eaaeca491e30d8a10cf99e9d351bdb65daad1681b4e54f264672188be0469655bad9155.jpeg",
      votes: 2,
      href: "/podcasts/armchair-expert-with-dax-shepard-07c29e40",
    },
  ],
  "gavinnewsom": [
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 3,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
    {
      name: "Real Talk with Zuby",
      imageUrl: "https://media.redcircle.com/images/2025/5/12/18/901ac81c-4468-4dac-8e7c-72d906535284_9b91-4475-a3ba-e0a916b9a771_1547326373-artwork.jpg",
      votes: 1,
      href: "/podcasts/real-talk-with-zuby-2ada8428",
    },
    {
      name: "Unsubscribe Podcast",
      imageUrl: "https://megaphone.imgix.net/podcasts/8c71a7ae-ad7d-11ed-8374-0bf4bcdcb553/image/unsub6.png?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 1,
      href: "/podcasts/unsubscribe-podcast-a3e02b26",
    },
  ],
  "bryan_johnson": [
    {
      name: "Paul Saladino MD podcast",
      imageUrl: "https://d3t3ozftmdmh3i.cloudfront.net/staging/podcast_uploaded_nologo/35339296/35339296-1690817446624-fc3c676aad673.jpg",
      votes: 6,
      href: "/podcasts/paul-saladino-md-podcast-dcc753e5",
    },
    {
      name: "Lex Fridman Podcast",
      imageUrl: "https://lexfridman.com/wordpress/wp-content/uploads/powerpress/artwork_3000-230.png",
      votes: 1,
      href: "/podcasts/lex-fridman-podcast-680cae3c",
    },
    {
      name: "Real Talk with Zuby",
      imageUrl: "https://media.redcircle.com/images/2025/5/12/18/901ac81c-4468-4dac-8e7c-72d906535284_9b91-4475-a3ba-e0a916b9a771_1547326373-artwork.jpg",
      votes: 1,
      href: "/podcasts/real-talk-with-zuby-2ada8428",
    },
  ],
  "danwwang": [
    {
      name: "Dwarkesh Podcast",
      imageUrl: "https://substackcdn.com/feed/podcast/69345/db6ef1755a45c6e0e7a478f6dbe68984.jpg",
      votes: 12,
      href: "/podcasts/dwarkesh-podcast-417b8c2c",
    },
  ],
  "itsdeaann": [
    {
      name: "The Joe Rogan Experience",
      imageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 106,
      href: "/podcasts/the-joe-rogan-experience-684639a4",
    },
  ],
  "thom_wolf": [
    {
      name: "Critical Thinking - Bug Bounty Podcast",
      imageUrl: "https://media.rss.com/ctbbpodcast/20230103_010106_0e65ba1e106bce7039a92b0a1292f84d.jpg",
      votes: 12,
      href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348",
    },
  ],
  "sircalebhammer": [
    {
      name: "Unsubscribe Podcast",
      imageUrl: "https://megaphone.imgix.net/podcasts/8c71a7ae-ad7d-11ed-8374-0bf4bcdcb553/image/unsub6.png?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
      votes: 9,
      href: "/podcasts/unsubscribe-podcast-a3e02b26",
    },
    {
      name: "Painkiller Already",
      imageUrl: "https://pbcdn1.podbean.com/imglogo/image-logo/252620/PKALogoNew.jpg",
      votes: 3,
      href: "/podcasts/painkiller-already-8ff43d09",
    },
  ],
};

/**
 * Real podcast uuids, needed so a share describes the actual nomination
 * (useShare's `guest` target is keyed on podcast id + nominee handle) rather
 * than a generic payload. Pulled from /api/v2/podcasts?slug= on 2026-08-03.
 */
export const PODCAST_IDS: Record<string, string> = {
  "the-joe-rogan-experience-684639a4": "23bc333e-295a-48d9-b873-0e3d5e882f95",
  "relentless-147d8514": "6a53b3c0-e4b5-4e69-b7e0-9f4221629435",
  "wtf-is-with-nikhil-kamath-7a0d3fa2": "ccaae783-42be-4dd6-81a9-651b0c67e2c6",
  "pbd-podcast-9997d141": "a44ff2a5-5c5c-4c41-b2cd-7f09ca7bb390",
  "lex-fridman-podcast-680cae3c": "04b431d8-07d7-4490-a4ad-12dd37299e5e",
  "dwarkesh-podcast-417b8c2c": "91c6cb3d-7014-4805-b7ba-5dd022bb5a34",
};

export interface FeaturedComment {
  name: string;
  imageUrl: string;
  comment: string;
}

/** A `Nominee` plus what its top supporters filed — same identity fields
 *  (including the optional `slug`/`showId` added for live top-3 selection),
 *  extended rather than duplicated so the two shapes can't drift apart. */
/**
 * One line of a nomination's own live activity, for the ticker on its featured
 * card. Deliberately OPTIONAL on FeaturedNomination: the static fallback rows
 * carry no activity, and a card with none renders no ticker at all rather than
 * a fabricated "someone just voted".
 */
export type { NominationActivity };

export interface FeaturedNomination extends Nominee {
  comments: FeaturedComment[];
  topics: TopicItem[];
}

/**
 * The featured carousel. Four open nominations, each carrying what its own
 * supporters actually wrote: comments from the nomination page's signature
 * rows, questions and topics from GET /api/v2/topics with their real upvote
 * counts (pulled 2026-08-03).
 *
 * `source` is kept per row and rendered, because it is the difference between
 * a question a fan filed and one dLogos drafted. Elon's slide is entirely
 * drafted rows at 0 upvotes, and says so rather than passing them off as
 * demand. Supporter names are shortened to first name + last initial, the form
 * the nomination page itself uses for signature rows.
 */
export const FEATURED_NOMINATIONS: FeaturedNomination[] = [
  {
    handle: "richardheartwin",
    name: "Richard Heart",
    shortName: "Richard",
    imageUrl: "https://pbs.twimg.com/profile_images/1632645828761337858/-LWWI_Pf_400x400.jpg",
    votes: 1185,
    showName: "The Joe Rogan Experience",
    showSlug: "the-joe-rogan-experience-684639a4",
    showImageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/richard-heart-7b4556",
    comments: [
      { name: "Kevin L.", imageUrl: "", comment: "Richard Heart is underrated right now yall missin out" },
      { name: "Murray", imageUrl: "", comment: "I really want the PulseChain Exchange/ Trading platform to gain prominence again, as it was so fast and not expensive to trade with. Ethernet was very expensive to use and Richard Heart solved that problem." },
      { name: "Fennders K.", imageUrl: "", comment: "Richard Heart is the most polarizing figure in crypto. People either love him or hate him. Personally, I think he’s brilliant. He has created a truly decentralized blockchain, PulseChain, that many, including myself, believe is the future for digital assets. He’d be an amazing g guest on Rogan and would put on a master class of what digital self-custody, anonymity, and true decentralization means for every person." },
    ],
    topics: [
      { title: "Richard Heart's thoughts on upcoming crypto regulations", votes: 1, source: "user", kind: "topic" },
      { title: "Richard, what are your predictions for the crypto market in the next year?", votes: 0, source: "ai", kind: "question" },
      { title: "Richard, how do you respond to recent criticisms of your crypto projects?", votes: 0, source: "ai", kind: "question" },
      { title: "Richard Heart's latest crypto project: what's new?", votes: 0, source: "ai", kind: "topic" },
    ],
  },
  {
    handle: "lily4liberty",
    name: "Lily Tang Williams",
    shortName: "Lily",
    imageUrl: "https://pbs.twimg.com/profile_images/1908203600603418624/yBZDvBiL.jpg",
    votes: 890,
    showName: "The Joe Rogan Experience",
    showSlug: "the-joe-rogan-experience-684639a4",
    showImageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/lily-tang-williams-ab3e19",
    comments: [
      { name: "Julie D.", imageUrl: "", comment: "I love Lily. She deserves a chance." },
      { name: "Nichole H.", imageUrl: "", comment: "This would be a most listened to podcast, hands down.  I'd love to hear her unvarnished opinion on US/China relations, as well as what she's planning to do next.  We need more engaged true American immigrants participating in the current political debate.  Thank you!" },
    ],
    topics: [
      { title: "Can you elaborate on China's 'soft power invasion' and its impact on U.S. resources?", votes: 3, source: "user", kind: "question" },
      { title: "Explore Lily's perspective on China's 'soft power invasion' in U.S. agriculture and water systems.", votes: 3, source: "user", kind: "topic" },
      { title: "How do you view the similarities between Mao's Cultural Revolution and today's campus protests?", votes: 1, source: "user", kind: "question" },
      { title: "The role of Chinese immigrants in U.S. politics: perspectives from Lily Tang Williams", votes: 1, source: "user", kind: "topic" },
    ],
  },
  {
    handle: "saylor",
    name: "Michael Saylor",
    shortName: "Michael",
    imageUrl: "https://pbs.twimg.com/profile_images/1485632175932383235/8t0DGo6V.jpg",
    votes: 333,
    showName: "The Joe Rogan Experience",
    showSlug: "the-joe-rogan-experience-684639a4",
    showImageUrl: "https://megaphone.imgix.net/podcasts/8e5bcebc-ca16-11ee-89f0-0fa0b9bdfc7c/image/11f568857987283428d892402e623b21.jpg?ixlib=rails-4.3.1&max-w=3000&max-h=3000&fit=crop&auto=format,compress",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/michael-saylor-cedb7d",
    comments: [
      { name: "ankit b.", imageUrl: "", comment: "would love to see it" },
      { name: "Sufyan Q.", imageUrl: "", comment: "Michael saylor is an expert on bitcoin i would like to hear from from." },
      { name: "Steven C.", imageUrl: "", comment: "i love michael saylor" },
    ],
    topics: [
      { title: "Given MicroStrategy is heavily leveraged on Bitcoin options, what does Saylor make of reports that current market conditions might trigger a death spiral?", votes: 3, source: "user", kind: "question" },
      { title: "What data would change your mind about Bitcoin?", votes: 1, source: "user", kind: "question" },
      { title: "the future of the Bitcoin mining sector", votes: 1, source: "user", kind: "topic" },
      { title: "Bitcoin price action in 2026", votes: 1, source: "user", kind: "topic" },
    ],
  },
];

export interface BlogPost {
  slug: string;
  title: string;
  dek: string;
  category: string;
  readLabel: string;
  dateLabel: string;
  coverImageUrl: string;
  href: string;
}

/**
 * The three most recent posts from GET /api/v2/blog/posts on dlogos.xyz
 * (pulled 2026-08-03). Title, dek, category, cover and date are verbatim prod
 * values, hyphens and all. `readLabel` is the one DERIVED field: the API
 * stores no reading time, so it is words(content_md) / 225, rounded, computed
 * from each post's real body at capture time rather than guessed.
 */
export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "socratic-dialogue-didnt-die-it-moved-to-podcasts",
    title: "Socratic Dialogue Didn't Die - It Moved to Podcasts",
    dek: "Socratic dialogue was never a genre, it was a method: long, unscripted, question-driven pursuit of truth. That method resurfaced almost unchanged in long-form podcasting, and dLogos is testing the one variable it never let audiences touch: who gets asked next.",
    category: "Frameworks",
    readLabel: "9 min read",
    dateLabel: "Aug 3",
    coverImageUrl:
      "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/blog-images/blog/1785506823291/socratic-dialogue-cover.png",
    href: "/blog/socratic-dialogue-didnt-die-it-moved-to-podcasts",
  },
  {
    slug: "beyond-joe-rogan-7-other-podcasts-where-your-vote-can-land-the-next-big-guest",
    title: "Beyond Joe Rogan: 7 Other Podcasts Where Your Vote Can Land the Next Big Guest",
    dek: "Joe Rogan isn't the only host fans can move. Here are seven other climbing podcasts, plus how a public vote for podcast guests can help shape who gets booked next.",
    category: "Campaigns",
    readLabel: "5 min read",
    dateLabel: "Jul 30",
    coverImageUrl:
      "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/blog-images/blog/1785247173023/beyond-joe-rogan-cover.png",
    href: "/blog/beyond-joe-rogan-7-other-podcasts-where-your-vote-can-land-the-next-big-guest",
  },
  {
    slug: "joe-rogans-most-requested-interviews-what-fans-are-voting-for-right-now",
    title: "Joe Rogan's Most-Requested Interviews: What Fans Are Voting For Right Now",
    dek: "A look at who fans are currently voting to get on The Joe Rogan Experience, using dLogos's live, public nomination data instead of guesswork.",
    category: "Campaigns",
    readLabel: "5 min read",
    dateLabel: "Jul 30",
    coverImageUrl:
      "https://dicjduxihmitmrniptqe.supabase.co/storage/v1/object/public/blog-images/blog/1784517412113/joe-rogan-most-requested-interviews-cover.png",
    href: "/blog/joe-rogans-most-requested-interviews-what-fans-are-voting-for-right-now",
  },
];
