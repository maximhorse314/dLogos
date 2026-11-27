/**
 * Last-known-good production fallback for the standalone prototype and for a
 * failed live loader. The signed-out homepage normally replaces every value
 * here during SSR via lib/load-delphi-landing.ts.
 *
 * Pulled 2026-08-03 from dlogos.xyz: the counters from `get_global_metrics`
 * (via the homepage SSR payload) and the feed from GET /api/v2/activity.
 * Every actor, nominee, show and timestamp below is a real row.
 */

/** The moment the snapshot was taken. Relative times are computed against
 *  THIS, never Date.now() — a live clock would drift SSR from client and
 *  quietly re-label rows as the prototype ages. */
export const SNAPSHOT_AT = "2026-08-03T21:30:00.000Z";

export interface PlatformStat {
  value: string;
  label: string;
  /** False = no data source backs this figure. Kept per Ankit's call to match
   *  homepage-v7's band exactly; flagged here so nobody later mistakes it for
   *  a measured number. `get_global_metrics` returns podcasts/speakers/
   *  nominations/votes and nothing else, and its real podcast count on
   *  2026-08-03 was 2,831,367 — not 4M+. */
  backed: boolean;
}

/** dLogos' own activity. */
export const STATS_COMMUNITY: PlatformStat[] = [
  { value: "3,381", label: "Nominations", backed: true },
  { value: "8,527", label: "Votes cast", backed: true },
  { value: "30,565", label: "Active fans", backed: false },
];

/** The catalogue behind it. */
export const STATS_DIRECTORY: PlatformStat[] = [
  { value: "4M+", label: "Podcasts", backed: false },
  { value: "24,755", label: "Speakers", backed: true },
];

/**
 * `"pledge"` joins the three fan actions (P6a U5). A pledge row is only ever
 * built from `get_public_pledge_activity`, whose predicate is
 * `pledge_on_leaderboard` -- so a backer who chose privacy has NO ROW here, not
 * an anonymised one.
 */
export type ActivityKind = "vote" | "question" | "topic" | "pledge";

export interface ActivityRow {
  id: string;
  kind: ActivityKind;
  actorName: string;
  /** Raw profiles.image_url — often a BARE FILENAME, so it must go through
   *  getAvatarImageUrl before the proxy (g66). Empty means render initials. */
  actorImage: string;
  target: string;
  podcastName: string;
  href: string;
  createdAt: string;
  /**
   * A pledge row's TOTAL, in cents. Absent on every other kind, and the TOTAL
   * only (D7): no earmark, no fee, no beneficiary -- the RPC does not return
   * those columns at all.
   */
  pledgeAmountCents?: number;
}

export const ACTIVITY_ROWS: ActivityRow[] = [
  {
    id: "a6c6bddc-9e0d-4b3e-9ddc-9ac7f1441800",
    kind: "vote",
    actorName: "Brian Lowenstein",
    actorImage: "b__lowey_1813334364308004864_5D01ZF6z.jpg",
    target: "Ben Goertzel",
    podcastName: "Win-Win with Liv Boeree",
    href: "/podcasts/win-win-with-liv-boeree-c67b3253/guests/bengoertzel",
    createdAt: "2026-08-03T21:15:03.29124+00:00",
  },
  {
    id: "287e4b09-95bb-4a26-8cef-8b0a2d5d5b3c",
    kind: "vote",
    actorName: "Timothy Pettit",
    actorImage: "",
    target: "clem 🤗",
    podcastName: "Darknet Diaries",
    href: "/podcasts/darknet-diaries-a9fd420a/guests/clementdelangue",
    createdAt: "2026-08-03T17:47:25.804711+00:00",
  },
  {
    id: "34cefbb3-27f6-43ff-801e-ff4caec41c60",
    kind: "vote",
    actorName: "Rishi Bhushan",
    actorImage: "",
    target: "Andrew D. Huberman, Ph.D.",
    podcastName: "The Prof G Pod with Scott Galloway",
    href: "/podcasts/the-prof-g-pod-with-scott-galloway-2f0bac40/guests/hubermanlab",
    createdAt: "2026-08-03T07:11:22.932015+00:00",
  },
  {
    id: "38a6dc10-36d4-47a2-b3aa-3d654f38f44c",
    kind: "vote",
    actorName: "Rishi Bhushan",
    actorImage: "",
    target: "Bryan Johnson",
    podcastName: "Paul Saladino MD podcast",
    href: "/podcasts/paul-saladino-md-podcast-dcc753e5/guests/bryan_johnson",
    createdAt: "2026-08-01T01:42:59.457031+00:00",
  },
  {
    id: "3aabdb66-bdd0-442b-9209-8a996d7f5e59",
    kind: "vote",
    actorName: "Timothy Pettit",
    actorImage: "",
    target: "Bryan Johnson",
    podcastName: "Paul Saladino MD podcast",
    href: "/podcasts/paul-saladino-md-podcast-dcc753e5/guests/bryan_johnson",
    createdAt: "2026-07-31T18:26:11.310567+00:00",
  },
  {
    id: "6f07562c-5481-48c5-84e9-6c0b351fbd2c",
    kind: "vote",
    actorName: "Dagmawi Yesuf",
    actorImage: "",
    target: "Caleb Hammer",
    podcastName: "Unsubscribe Podcast",
    href: "/podcasts/unsubscribe-podcast-a3e02b26/guests/sircalebhammer",
    createdAt: "2026-07-31T16:47:51.837593+00:00",
  },
  {
    id: "1211de29-1871-4e3a-a4f4-46c1828052ff",
    kind: "vote",
    actorName: "Dagmawi Yesuf",
    actorImage: "",
    target: "Elon Musk",
    podcastName: "Relentless",
    href: "/podcasts/relentless-147d8514/guests/elonmusk",
    createdAt: "2026-07-31T16:47:45.632128+00:00",
  },
  {
    id: "352e258b-17cf-4069-8669-ad9407371d3f",
    kind: "vote",
    actorName: "Dagmawi Yesuf",
    actorImage: "",
    target: "Kirsche 🥥 🧁",
    podcastName: "Unsubscribe Podcast",
    href: "/podcasts/unsubscribe-podcast-a3e02b26/guests/kirscheverstahl",
    createdAt: "2026-07-31T16:47:40.477239+00:00",
  },
  {
    id: "21709f18-6b01-49fa-a640-294a1e395a41",
    kind: "vote",
    actorName: "Dagmawi Yesuf",
    actorImage: "",
    target: "Richard Heart",
    podcastName: "The Joe Rogan Experience",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/richardheartwin",
    createdAt: "2026-07-31T16:47:36.013564+00:00",
  },
  {
    id: "613f61e6-d064-4ebf-adc0-05b41c9d9888",
    kind: "vote",
    actorName: "Dagmawi Yesuf",
    actorImage: "",
    target: "Thomas Wolf",
    podcastName: "Critical Thinking - Bug Bounty Podcast",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/thom_wolf",
    createdAt: "2026-07-31T16:47:31.467323+00:00",
  },
  {
    id: "11b3cca0-31d1-4018-96cd-04d33bfca720",
    kind: "vote",
    actorName: "Dagmawi Yesuf",
    actorImage: "",
    target: "Bryan Johnson",
    podcastName: "Paul Saladino MD podcast",
    href: "/podcasts/paul-saladino-md-podcast-dcc753e5/guests/bryan_johnson",
    createdAt: "2026-07-31T16:46:33.828189+00:00",
  },
  {
    id: "a0797c01-ffa1-41cf-867a-56d55fb9ed20",
    kind: "vote",
    actorName: "Pruthvi Raj",
    actorImage: "",
    target: "Bryan Johnson",
    podcastName: "Paul Saladino MD podcast",
    href: "/podcasts/paul-saladino-md-podcast-dcc753e5/guests/bryan_johnson",
    createdAt: "2026-07-31T16:45:48.102122+00:00",
  },
  {
    id: "1586f3ff-eff7-4847-9812-1fe576adce38",
    kind: "vote",
    actorName: "Sufyan Qureshi",
    actorImage: "",
    target: "Bryan Johnson",
    podcastName: "Paul Saladino MD podcast",
    href: "/podcasts/paul-saladino-md-podcast-dcc753e5/guests/bryan_johnson",
    createdAt: "2026-07-31T16:43:44.309116+00:00",
  },
  {
    id: "096c38ca-94a7-4540-802d-23fa837575bf",
    kind: "vote",
    actorName: "Diyan Apostolov",
    actorImage: "",
    target: "Thomas Wolf",
    podcastName: "Critical Thinking - Bug Bounty Podcast",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/thom_wolf",
    createdAt: "2026-07-30T07:32:38.719372+00:00",
  },
  {
    id: "69d14b2c-86b5-427c-9821-6400130d728c",
    kind: "vote",
    actorName: "Peter Berkman",
    actorImage: "",
    target: "Nick Bryant",
    podcastName: "The Joe Rogan Experience",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/nick__bryant",
    createdAt: "2026-07-30T04:18:31.32793+00:00",
  },
  {
    id: "7e610632-6a2f-42a9-95e0-df08bf6f2200",
    kind: "vote",
    actorName: "Arnob Muhammad",
    actorImage: "",
    target: "Thomas Wolf",
    podcastName: "Critical Thinking - Bug Bounty Podcast",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/thom_wolf",
    createdAt: "2026-07-30T02:28:10.456579+00:00",
  },
  {
    id: "1fee3cd6-77c9-4784-b970-fdf54ee2a65d",
    kind: "vote",
    actorName: "Ankit Bhatia",
    actorImage: "e30754de-782f-49e9-920e-b61006945d38_9zk0l5fkir8.png",
    target: "Thomas Wolf",
    podcastName: "Critical Thinking - Bug Bounty Podcast",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/thom_wolf",
    createdAt: "2026-07-29T23:02:59.043339+00:00",
  },
  {
    id: "d6165430-67a0-4ffe-bb97-d4b04738efd1",
    kind: "vote",
    actorName: "Jack Ros",
    actorImage: "",
    target: "Thomas Wolf",
    podcastName: "Critical Thinking - Bug Bounty Podcast",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/thom_wolf",
    createdAt: "2026-07-29T22:29:35.337322+00:00",
  },
  {
    id: "e6fbbc3d-5705-4181-8021-0657d272d611",
    kind: "vote",
    actorName: "Brian Lowenstein",
    actorImage: "b__lowey_1813334364308004864_5D01ZF6z.jpg",
    target: "Jobert Abma",
    podcastName: "Critical Thinking - Bug Bounty Podcast",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/jobertabma",
    createdAt: "2026-07-29T22:07:11.356572+00:00",
  },
  {
    id: "fae20268-7d20-4fe7-b5b2-a5365d090fee",
    kind: "vote",
    actorName: "Joaquin Duran",
    actorImage: "",
    target: "Thomas Wolf",
    podcastName: "Critical Thinking - Bug Bounty Podcast",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/thom_wolf",
    createdAt: "2026-07-29T21:46:52.271157+00:00",
  },
  {
    id: "0302d71b-ef54-4fbe-9b2e-feb4bb210095",
    kind: "vote",
    actorName: "Rishi Bhushan",
    actorImage: "",
    target: "Elon Musk",
    podcastName: "Relentless",
    href: "/podcasts/relentless-147d8514/guests/elonmusk",
    createdAt: "2026-07-29T21:37:16.061524+00:00",
  },
  {
    id: "12f9a71c-e476-42d3-8fff-2866074a6230",
    kind: "vote",
    actorName: "Justin Gardner",
    actorImage: "",
    target: "Thomas Wolf",
    podcastName: "Critical Thinking - Bug Bounty Podcast",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/thom_wolf",
    createdAt: "2026-07-29T21:31:41.966981+00:00",
  },
  {
    id: "3da9f3f4-32a9-47f4-962b-b55c69e8dfb8",
    kind: "vote",
    actorName: "Sufyan Qureshi",
    actorImage: "",
    target: "Alex Jones",
    podcastName: "The Joe Rogan Experience",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/realalexjones",
    createdAt: "2026-07-29T20:56:59.230284+00:00",
  },
  {
    id: "4cb9ca89-1db4-46d1-998a-6d9bf002907b",
    kind: "vote",
    actorName: "Brian Lowenstein",
    actorImage: "b__lowey_1813334364308004864_5D01ZF6z.jpg",
    target: "Thomas Wolf",
    podcastName: "Critical Thinking - Bug Bounty Podcast",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/thom_wolf",
    createdAt: "2026-07-29T20:01:44.83025+00:00",
  },
  {
    id: "dd4f5f7b-9059-483e-83a2-a065da164766",
    kind: "topic",
    actorName: "Rishi Bhushan",
    actorImage: "",
    target: "Thomas Wolf",
    podcastName: "Critical Thinking - Bug Bounty Podcast",
    href: "/podcasts/critical-thinking-bug-bounty-podcast-5e664348/guests/thom_wolf",
    createdAt: "2026-07-28T17:41:56.807292+00:00",
  },
  {
    id: "a14ed9ca-ebbd-4e3d-8725-1ecf0fd4cdef",
    kind: "question",
    actorName: "Advit Ahuja",
    actorImage: "",
    target: "Diljit Dosanjh",
    podcastName: "The Joe Rogan Experience",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/diljitdosanjh",
    createdAt: "2026-06-22T02:19:28.265178+00:00",
  },
  {
    id: "5e571ebf-e0b1-494a-9e91-1f1d7e626ec3",
    kind: "topic",
    actorName: "Advit Ahuja",
    actorImage: "",
    target: "Diljit Dosanjh",
    podcastName: "The Joe Rogan Experience",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/diljitdosanjh",
    createdAt: "2026-06-22T02:19:28.265178+00:00",
  },
  {
    id: "d4152a51-6e88-42ca-beb5-92da6c1b58ff",
    kind: "topic",
    actorName: "LuckyLuke 🇸🇮🏝🏔",
    actorImage: "luckyluke369_1842083684133871616_6LkjyoNb.jpg",
    target: "Richard Heart",
    podcastName: "The Tucker Carlson Show",
    href: "/podcasts/the-tucker-carlson-show-cd0e8b6f/guests/richardheartwin",
    createdAt: "2026-06-12T04:21:12.326364+00:00",
  },
  {
    id: "edf97c4e-fcc3-4a70-929b-f2ddd09d4b51",
    kind: "topic",
    actorName: "anonymous_147",
    actorImage: "",
    target: "Richard Heart",
    podcastName: "The Joe Rogan Experience",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/richardheartwin",
    createdAt: "2026-06-07T12:40:38.506872+00:00",
  },
  {
    id: "210e4706-a46b-4f3a-b77b-f852c0f2e053",
    kind: "topic",
    actorName: "anonymous_147",
    actorImage: "",
    target: "Kevin Hart",
    podcastName: "Lex Fridman Podcast",
    href: "/podcasts/lex-fridman-podcast-680cae3c/guests/kevinhart4real",
    createdAt: "2026-05-23T15:06:27.960032+00:00",
  },
  {
    id: "745fbb86-be69-4317-a174-c69bde29b745",
    kind: "topic",
    actorName: "Ankit Bhatia",
    actorImage: "e30754de-782f-49e9-920e-b61006945d38_9zk0l5fkir8.png",
    target: "Sam Altman",
    podcastName: "WTF is with Nikhil Kamath",
    href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/sama",
    createdAt: "2026-04-30T17:06:20.937248+00:00",
  },
  {
    id: "b44750fa-0559-47c3-9361-b5e750f7fcaa",
    kind: "question",
    actorName: "Brian Lowenstein",
    actorImage: "b__lowey_1813334364308004864_5D01ZF6z.jpg",
    target: "Anand Mahindra",
    podcastName: "WTF is with Nikhil Kamath",
    href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/anandmahindra",
    createdAt: "2026-04-28T21:38:34.847486+00:00",
  },
  {
    id: "a3f484a4-ad38-4f75-ac03-6838b0351e24",
    kind: "topic",
    actorName: "Brian Lowenstein",
    actorImage: "b__lowey_1813334364308004864_5D01ZF6z.jpg",
    target: "Anand Mahindra",
    podcastName: "WTF is with Nikhil Kamath",
    href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/anandmahindra",
    createdAt: "2026-04-28T21:38:34.847486+00:00",
  },
  {
    id: "9cd9f45c-6774-451a-a439-696ac53fb06f",
    kind: "question",
    actorName: "Brian Lowenstein",
    actorImage: "b__lowey_1813334364308004864_5D01ZF6z.jpg",
    target: "Anand Mahindra",
    podcastName: "WTF is with Nikhil Kamath",
    href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/anandmahindra",
    createdAt: "2026-04-28T21:38:34.453527+00:00",
  },
  {
    id: "4c537ee9-f137-4be5-8cbb-4f721132484d",
    kind: "topic",
    actorName: "Brian Lowenstein",
    actorImage: "b__lowey_1813334364308004864_5D01ZF6z.jpg",
    target: "Anand Mahindra",
    podcastName: "WTF is with Nikhil Kamath",
    href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/anandmahindra",
    createdAt: "2026-04-28T21:38:34.453527+00:00",
  },
  {
    id: "4362c8a9-8636-4fce-a954-86515bf5ecc4",
    kind: "question",
    actorName: "Nanya Business",
    actorImage: "",
    target: "Anand Mahindra",
    podcastName: "WTF is with Nikhil Kamath",
    href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/anandmahindra",
    createdAt: "2026-04-28T21:38:33.851129+00:00",
  },
  {
    id: "0ac8b09f-9e44-4ef1-aa61-a33cf62e433f",
    kind: "question",
    actorName: "Nanya Business",
    actorImage: "",
    target: "Anand Mahindra",
    podcastName: "WTF is with Nikhil Kamath",
    href: "/podcasts/wtf-is-with-nikhil-kamath-7a0d3fa2/guests/anandmahindra",
    createdAt: "2026-04-28T21:38:33.770917+00:00",
  },
  {
    id: "079a59e1-f865-47b8-b84c-36d47cbc0ba7",
    kind: "question",
    actorName: "Ankit Bhatia",
    actorImage: "e30754de-782f-49e9-920e-b61006945d38_9zk0l5fkir8.png",
    target: "Sadhguru",
    podcastName: "Making Sense with Sam Harris",
    href: "/podcasts/making-sense-with-sam-harris-7d28252b/guests/sadhgurujv",
    createdAt: "2026-04-22T21:08:50.090083+00:00",
  },
  {
    id: "90e9efd1-3eff-45c4-90e7-ded089c80f48",
    kind: "question",
    actorName: "Scott Mohr",
    actorImage: "",
    target: "Lily Tang Williams",
    podcastName: "The Joe Rogan Experience",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/lily4liberty",
    createdAt: "2026-04-16T21:52:25.998818+00:00",
  },
  {
    id: "eb84ab13-1ef2-4683-b2ee-736953394113",
    kind: "question",
    actorName: "Lawrence Wotton",
    actorImage: "",
    target: "Lily Tang Williams",
    podcastName: "The Joe Rogan Experience",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/lily4liberty",
    createdAt: "2026-04-16T21:52:25.998818+00:00",
  },
  {
    id: "aa2d1e2a-9968-4156-8602-a6e38f91aaa0",
    kind: "question",
    actorName: "Scott Mohr",
    actorImage: "",
    target: "Lily Tang Williams",
    podcastName: "The Joe Rogan Experience",
    href: "/podcasts/the-joe-rogan-experience-684639a4/guests/lily4liberty",
    createdAt: "2026-04-16T21:52:25.867896+00:00",
  },
];
