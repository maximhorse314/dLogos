import type { StudioData } from "./types";

/**
 * Seed data for the Host Studio prototype.
 *
 * ── PROVENANCE ───────────────────────────────────────────────────────────
 * REAL (pulled from prod on 2026-08-04, baked in — the app never fetches):
 *   · The podcast — WeAreLATech Los Angeles Startups Podcast, hosted by
 *     Espree Devora, id f81947f5-add0-4e46-9223-a3b75a9633c6, slug
 *     `wearelatech-los-angeles-startups-podcast-hosted-by-espree-devora-
 *     af961d1d`, artwork, 600 episodes, categories business / investing /
 *     technology, itunes_id 922313515, link http://wearelatech.com
 *     (GET /api/v2/podcasts?slug=…). Prod carries no `host` field for this
 *     show; the host is named in the show's own title and in its feed author
 *     string ("Espree Devora, spotlighting Silicon Beach tech companies").
 *   · `episodes` — the 10 most recent from the live feed via prod's
 *     GET /api/v2/podcasts/<id>/episodes-rss. Titles, dates, durations,
 *     per-episode artwork and audio URLs are verbatim.
 *   · `socialLinks` — all five reachable (HTTP 200) on 2026-08-04:
 *     wearelatech.com, twitter.com/wearelatech, instagram.com/wearelatech,
 *     youtube.com/@wearelatech (the personal @espreedevora YouTube handle
 *     404s, so the show handle is the one used), and the Apple URL built
 *     from prod's real itunes_id.
 *   · The artwork is a 3000x3000 render and the CDN serves no smaller one
 *     (every other size path 403s), so it is passed through our image proxy
 *     at full size. Measured: 615 KB show art, ~220 KB per episode, all
 *     under 0.6s cold — heavy but not the imgix cold-render trap.
 *
 * FICTIONAL:
 *   · EVERY guest row (`isReal: false`, so each renders the on-screen "demo"
 *     chip). This show has NO nominations in prod — verified: the public
 *     podcast record returns top_nominees: [], nominations_count: 0 and
 *     votes_count: 0. The names are real public figures in this show's orbit
 *     (LA founders, Silicon Beach investors); the NOMINATIONS and their vote
 *     counts are invented at demo scale. No real person is given a real
 *     photo — `imageUrl` is null on every row so they render as initials
 *     rather than hotlinked headshots, and `nominationUrl` points at the
 *     show's real page because these nomination pages do not exist.
 *   · The hero copy. Prod has no hero copy for this show, so both lines are
 *     OURS, written to stay faithful to the real feed description
 *     ("WeAreLATech spotlights startups fueling this city to become a top
 *     destination for tech and innovation…").
 *   · Every fan (names, @handles, emails, counts, amounts, timelines), all
 *     guest statuses/trends/questions/voters/dossiers, `stats`, `pledges`,
 *     `activity`, `topics`, `milestones`, `checklist`, `otherPodcasts`.
 *   · Episode `guestName` is read off the real title (and, for ep1, the real
 *     description). `guestProfileUrl` is null on EVERY row: none of the ten
 *     guests resolves to a dLogos profile (checked against
 *     GET /api/v2/profiles/search), so a link would 404.
 *
 * ── ARITHMETIC (machine-verified in __tests__/dataArithmetic.test.ts; no
 *    figure can be falsified by eye — g65) ─────────────────────────────────
 * Tuned to read as a healthy ~4.2k-fan show — a fifth the size of the show
 * this studio was first built against. Every delta is positive, and every
 * metric's DAILY rate rises as the window shortens (7d > 30d > 90d), so "up
 * and to the right" survives someone dividing by the window.
 *   · Σ guest lifetime votes = 2,400, and 90d 1,430 + prior-90d 970 = 2,400.
 *   · Σ guest `votesThisWeek` = 148 = stats["7d"].votes; the prior week
 *     (7th trend bucket) sums to 136, hence +12.
 *   · Σ of each guest's last-4 trend buckets = 520 = stats["30d"].votes;
 *     the prior 4 sum to 380, hence +140.
 *   · Every guest's `votesTrend` never falls week over week, ends on its own
 *     `votesThisWeek`, and its 8 buckets sit under its lifetime count. At
 *     this scale a request can hold flat for a week without that reading as
 *     decline, so the rule is "never falls" rather than "strictly rises".
 *   · A fan cannot vote more than once per nomination and this show has 10,
 *     so no NAMED fan's `votes` exceeds 10 — at this scale they lead on
 *     shares, referrals and dollars instead. "Anonymous supporters" is an
 *     aggregate of the other ~4,189 fans, so the per-person cap and the
 *     leaderboard score do not apply to it.
 *   · The money columns sum EXACTLY to the summary: Σ fan `boostsCents` =
 *     118,000 = pledges.chargedCents, and Σ fan `pledgesCents` = 624,000 =
 *     pledges.committedCents. Each fan's detail rows sum to their own column.
 *   · stats["90d"].pledgedCents === pledges.committedCents.
 *   · Σ fan `votes` (2,400) === Σ guest lifetime votes.
 *   · `totalFans` 4,200 and the request count both appear in
 *     `podcast.tagline`, pinned by the same suite, and the Fans tab derives
 *     its "+N more fans" aggregate line from totalFans rather than restating
 *     a number.
 *   · committed $6,240 sits a quarter of the way from the $5,000 rung to
 *     $10,000, so the ladder demos mid-climb.
 *   · The engagement composite lands on Shaping (62 of 100) with 13 points
 *     to Co-creating, so the "what moves this" next-tier row still renders
 *     rather than the card bottoming out at the top tier.
 *
 * ── ARITHMETIC, v2 additions (same suite, same rule) ─────────────────────
 *   · Σ `campaigns` committedCents = 624,000 = pledges.committedCents, and
 *     Σ chargedCents = 118,000 = pledges.chargedCents. Every campaign row
 *     sits at or above what the NAMED fans put into that nomination in their
 *     pledgeDetails/boostDetails; the gap is the anonymous aggregate, which
 *     carries no detail rows of its own.
 *   · Σ `campaigns` pageViews (16,400) + socialImpressions.podcastPageViews
 *     (8,200) = 24,600 = stats["90d"].pageViews. The impressions modal shows
 *     both halves and their sum.
 *   · Boost reach is DERIVED, not stored: $1 buys about 100 people (the same
 *     estimate the boost slider shows fans, lib/boost/constants.ts), so
 *     $1,180 of boosts = 118,000 impressions.
 *   · Σ `impactMoments` releases = 34,000 = pledges.releasedCents. The
 *     per-cause cards are an aggregation of that same array, so the timeline
 *     and the cards cannot drift apart.
 *   · Cause posts are bounded by the rest of the data: Σ newFans 179 < 410
 *     (90d), Σ visitors 2,400 < 24,600 page views, Σ pledged $500 < $6,240
 *     committed. Every post's `campaign` is a real `guests` row.
 *   · Each topic's `discussion` is no longer than its `comments` count, and
 *     no comment out-upvotes the topic it sits under.
 *   · Per-nomination milestone rungs are reachable: each sits within reach of
 *     its own campaign's committed total, not the show-wide one.
 *
 * ── ARITHMETIC, v3 additions (same suite, same rule) ─────────────────────
 *   · Sponsorship gross is ILLUSTRATIVE; the SPLIT is not. Every deal carries
 *     feePct 5, the one platform fee the rest of the product quotes, and the
 *     platform's share is derived by dealSplit() rather than stored: Rivian
 *     $48,000 → $2,400 / $45,600, ServiceTitan $24,000 → $1,200 / $22,800,
 *     Whatnot $9,000 → $450 / $8,550, Bird (ended) $12,000 → $600 / $11,400.
 *     Σ gross $93,000, Σ kept $88,350.
 *   · No inbound proposal offers more than the largest signed deal's gross,
 *     and every one names a real `guests` row.
 *   · Every zeitgeist card's quoted figure restates a row elsewhere in this
 *     file: t1 310 upvotes (the board's highest), t3 218, t7 96, Sam Altman
 *     4,900 platform-wide votes. Each nomination action names someone NOT on
 *     the board, so the request can actually be opened; each clip action
 *     names a real episode; each topic and cause action names a real row.
 *     Relevance scores are distinct, so the ranking is deterministic.
 *   · Transcription pricing is derived from the REAL episode runtimes: the
 *     ten episodes run 499 minutes, averaging 50, so the per-episode quote is
 *     $5.00 list and $4.00 after the Shaping discount.
 */

const PODCAST_SLUG =
  "wearelatech-los-angeles-startups-podcast-hosted-by-espree-devora-af961d1d";
const PODCAST_URL = `https://dlogos.xyz/podcasts/${PODCAST_SLUG}`;

/**
 * every.org serves its logos from Cloudinary, and the search API hands back a
 * 24px thumbnail — a quarter of what a 40px mark needs on a retina screen. The
 * asset id is the only part that varies, so the transform lives here once
 * rather than being retyped across twenty rows. Every id below was returned by
 * the live API on 2026-08-05 and every rendition was confirmed to serve 200.
 */
const everyOrgLogo = (assetId: string) =>
  `https://res.cloudinary.com/everydotorg/image/upload/c_lfill,w_96,h_96,dpr_2/c_crop,ar_1:1/q_auto,f_auto,fl_progressive/${assetId}`;

export const studioData: StudioData = {
  podcast: {
    name: "WeAreLATech Los Angeles Startups Podcast, hosted by Espree Devora",
    // The feed title is a sentence. The shell heading wears the short form and
    // keeps the full name on the switcher, the alt text and the hover title.
    shortName: "WeAreLATech",
    slug: PODCAST_SLUG,
    // RAW url — components proxy it at render. The CDN serves this render
    // only; every smaller size path 403s.
    imageUrl:
      "https://image.simplecastcdn.com/images/043e6fdf-3357-4933-ab4e-21f649d982d3/83368f04-9c38-4433-a688-99ac913d5394/3000x3000/1478659244-artwork.jpg?aid=rss_feed",
    hostName: "Espree Devora",
    category: "Technology",
    tagline: "600 episodes · 4,200 fans · 10 guest requests",
  },
  totalFans: 4200,
  otherPodcasts: [
    {
      name: "Silicon Beach Weekly",
      shortName: null,
      slug: "silicon-beach-weekly-demo",
      imageUrl: null,
      hostName: "Espree Devora",
      category: "Technology",
      tagline: "Demo second show",
    },
  ],

  stats: {
    "7d": {
      votes: 148, votesDelta: 12,
      newFans: 46, newFansDelta: 7,
      pageViews: 2180, pageViewsDelta: 260,
      pledgedCents: 58000, pledgedCentsDelta: 12000,
      shares: 21, sharesDelta: 4,
      topicsFiled: 12, topicsFiledDelta: 3,
      transcripts: 1, transcriptsDelta: 1,
      sponsorIntros: 1, sponsorIntrosDelta: 1,
    },
    "30d": {
      votes: 520, votesDelta: 140,
      newFans: 168, newFansDelta: 24,
      pageViews: 8900, pageViewsDelta: 1150,
      pledgedCents: 226000, pledgedCentsDelta: 41000,
      shares: 74, sharesDelta: 11,
      topicsFiled: 45, topicsFiledDelta: 7,
      transcripts: 2, transcriptsDelta: 1,
      sponsorIntros: 2, sponsorIntrosDelta: 1,
    },
    "90d": {
      votes: 1430, votesDelta: 460,
      newFans: 410, newFansDelta: 128,
      pageViews: 24600, pageViewsDelta: 6400,
      pledgedCents: 624000, pledgedCentsDelta: 198000,
      shares: 192, sharesDelta: 62,
      topicsFiled: 108, topicsFiledDelta: 31,
      transcripts: 3, transcriptsDelta: 3,
      sponsorIntros: 4, sponsorIntrosDelta: 2,
    },
  },

  // Every bucket set sums EXACTLY to stats[period].votes above. Changing a
  // vote total without changing its curve fails dataArithmetic.test.ts.
  voteTrend: {
    "7d": {
      buckets: [14, 17, 19, 22, 29, 26, 21],
      bucketLabels: ["29 Jul", "30 Jul", "31 Jul", "1 Aug", "2 Aug", "3 Aug", "4 Aug"],
      bucketWord: "one day",
    },
    "30d": {
      buckets: [64, 72, 81, 96, 118, 89],
      bucketLabels: ["6 Jul", "11 Jul", "16 Jul", "21 Jul", "26 Jul", "31 Jul"],
      bucketWord: "five days",
    },
    "90d": {
      buckets: [108, 122, 131, 145, 158, 172, 196, 214, 184],
      bucketLabels: ["7 May", "17 May", "27 May", "6 Jun", "16 Jun", "26 Jun", "6 Jul", "16 Jul", "26 Jul"],
      bucketWord: "ten days",
    },
  },
  activity: [
    { id: "a1", dateLabel: "2h ago", kind: "vote", text: "Renata C. voted for Evan Spiegel", actor: "Renata Cho", when: "Today, 09:12", context: "9 votes on this show. Also follows two other shows on dLogos.", ctaLabel: "Send thanks" },
    { id: "a17", dateLabel: "3h ago", kind: "sponsor", text: "Rivian answered your intro request on the Kara Nortman campaign", actor: "Rivian", when: "Today, 08:20", context: "Sponsor since 2024. They run on the hardware and mobility requests only.", ctaLabel: "Open the sponsor" },
    { id: "a2", dateLabel: "5h ago", kind: "pledge", text: "Omar S. pledged $150 toward Kara Nortman", actor: "Omar Silva", when: "Today, 06:41", context: "Your largest backer. $550 pledged in total.", ctaLabel: "Send thanks" },
    { id: "a3", dateLabel: "9h ago", kind: "topic", text: "Tobias V. asked \u201cWhat does a seed round in LA actually cost you in equity?\u201d", actor: "Tobias Vance", when: "Today, 02:30", context: "Files more questions than anyone else on the show.", ctaLabel: "Answer this" },
    { id: "a4", dateLabel: "Yesterday", kind: "share", text: "Halima O. shared the Palmer Luckey request on X", actor: "Halima Okafor", when: "Jul 31, 18:05", context: "31 shares to date. Her links brought in 14 new fans.", ctaLabel: "Reshare it" },
    { id: "a5", dateLabel: "Yesterday", kind: "vote", text: "Nina A. voted for Mark Suster", actor: "Nina Alvarez", when: "Jul 31, 14:22", context: "Your top fan by contribution score.", ctaLabel: "Send thanks" },
    { id: "a18", dateLabel: "Yesterday", kind: "sponsor", text: "ServiceTitan opened the impact report you sent", actor: "ServiceTitan", when: "Jul 31, 15:12", context: "Weighing the Mark Suster and Eva Ho requests.", ctaLabel: "Send the assets" },
    { id: "a19", dateLabel: "Jul 29", kind: "sponsor", text: "Whatnot asked what sponsoring one request covers", actor: "Whatnot", when: "Jul 29, 11:40", context: "Invited to the Evan Spiegel request. No answer sent yet.", ctaLabel: "Answer them" },
    { id: "a6", dateLabel: "Jul 28", kind: "follow", text: "Sunny B. started following the show", actor: "Sunny Bhatt", when: "Jul 28, 11:03", context: "Arrived from the Eva Ho request.", ctaLabel: "Say hello" },
    { id: "a7", dateLabel: "Jul 28", kind: "vote", text: "Grant M. voted for Palmer Luckey", actor: "Grant Mireles", when: "Jul 28, 09:47", context: "$90 boosted across three requests.", ctaLabel: "Send thanks" },
    { id: "a8", dateLabel: "Jul 27", kind: "topic", text: "Kofi M. asked \u201cWhy do LA founders still fly to Sand Hill Road to raise?\u201d", actor: "Kofi Mensah", when: "Jul 27, 20:14", context: "Files questions on fundraising and the LA ecosystem. 96 upvotes on this one.", ctaLabel: "Answer this" },
    { id: "a9", dateLabel: "Jul 26", kind: "pledge", text: "Nina A. pledged $200 toward Evan Spiegel", actor: "Nina Alvarez", when: "Jul 26, 16:58", context: "$420 pledged in total. Charged only if the episode happens.", ctaLabel: "Send thanks" },
    { id: "a10", dateLabel: "Jul 25", kind: "share", text: "Wes T. shared the show page in a founders newsletter", actor: "Wes Tanaka", when: "Jul 25, 08:30", context: "Writes a weekly LA startup roundup. 2 fans referred.", ctaLabel: "Reshare it" },
    { id: "a11", dateLabel: "Jul 24", kind: "vote", text: "Elena M. voted for Bill Gross", actor: "Elena Marsh", when: "Jul 24, 19:20", context: "Joined in June. Five votes so far.", ctaLabel: "Send thanks" },
    { id: "a12", dateLabel: "Jul 23", kind: "topic", text: "Sunny B. asked \u201cDoes an LA founder still need a Bay Area lead investor?\u201d", actor: "Sunny Bhatt", when: "Jul 23, 13:11", context: "Second question this month.", ctaLabel: "Answer this" },
    { id: "a13", dateLabel: "Jul 22", kind: "pledge", text: "Kofi M. pledged $20 toward Jesse Draper", actor: "Kofi Mensah", when: "Jul 22, 21:44", context: "Pledges small and often. Four in the last quarter.", ctaLabel: "Send thanks" },
    { id: "a14", dateLabel: "Jul 21", kind: "follow", text: "June P. started following the show", actor: "June Park", when: "Jul 21, 07:52", context: "Newest fan on the leaderboard.", ctaLabel: "Say hello" },
    { id: "a15", dateLabel: "Jul 20", kind: "share", text: "Renata C. shared the Kara Nortman request on X", actor: "Renata Cho", when: "Jul 20, 10:05", context: "38 shares to date.", ctaLabel: "Reshare it" },
    { id: "a16", dateLabel: "Jul 19", kind: "vote", text: "Omar S. voted for Evan Spiegel", actor: "Omar Silva", when: "Jul 19, 17:36", context: "Votes on nearly every request you open.", ctaLabel: "Send thanks" },
  ],

  // FICTIONAL nominations for real public figures — see the provenance block.
  // Every row is isReal: false, so each carries the on-screen "demo" chip and
  // no avatar is hotlinked (imageUrl null → initials).
  guests: [
    {
      id: "g-spiegel",
      name: "Evan Spiegel",
      handle: null,
      imageUrl: null,
      bio: "Snap co-founder; built and kept a public company in Santa Monica.",
      votes: 560,
      voteSources: [
        { label: "Your dLogos page", votes: 319 },
        { label: "Shares on X", votes: 123 },
        { label: "Vote widget on your site", votes: 73 },
        { label: "Direct links", votes: 45 },
      ],
      votesThisWeek: 34,
      votesTrend: [22, 23, 25, 26, 27, 29, 32, 34],
      questionsTrend: [3, 3, 4, 4, 5, 5, 6, 7],
      status: "contacted",
      topQuestions: [
        "What kept Snap in Los Angeles when every investor told you to move north?",
        "Which product bet cost the most and taught you the least?",
        "How do you decide a feature is worth shipping when it will be copied inside a quarter?",
      ],
      topVoters: ["Renata Cho", "Nina Alvarez", "Omar Silva", "Tobias Vance"],
      dossier: {
        summary:
          "Co-founded Snap in 2011 and has run it from Los Angeles ever since, through a public listing and two full platform rewrites. The rare founder in this city who built at Bay Area scale without leaving, which is the argument this show has been having for a decade.",
        whyNow:
          "Every LA founder is asked the same question at their seed round, and he is the one person whose answer is a public company rather than an opinion. He has never given it in long form to an LA audience.",
        angles: [
          "Why the company stayed south, in his words rather than a recruiter's",
          "What being copied by a larger platform actually does to a roadmap",
          "Hiring senior engineers in a city that does not train them at scale",
          "What he would need to see to say LA is finished as a tech city",
        ],
        recentWork: [
          "Public commentary on building outside the Bay Area",
          "Product keynotes on camera and augmented reality",
        ],
      },
      appearances: [
        { id: "g-spiegel-ap1", showName: "Code Conference", title: "On staying in Santa Monica", dateLabel: "Jun 2026", isOwnShow: false },
        { id: "g-spiegel-ap2", showName: "Acquired", title: "The Snap story", dateLabel: "Mar 2026", isOwnShow: false },
      ],
      nominationUrl: PODCAST_URL,
      isReal: false,
    },
    {
      id: "g-suster",
      name: "Mark Suster",
      handle: "@msuster",
      imageUrl: null,
      bio: "Upfront Ventures partner; the most public voice in LA venture.",
      votes: 425,
      voteSources: [
        { label: "Your dLogos page", votes: 242 },
        { label: "Shares on X", votes: 94 },
        { label: "Vote widget on your site", votes: 55 },
        { label: "Direct links", votes: 34 },
      ],
      votesThisWeek: 26,
      votesTrend: [16, 17, 18, 19, 20, 22, 24, 26],
      questionsTrend: [2, 3, 3, 3, 4, 4, 5, 5],
      status: "new",
      topQuestions: [
        "What does a seed round in LA actually cost you in equity?",
        "Which LA companies did Upfront pass on, and what did the pass get wrong?",
        "How much of a term sheet is priced on the founder being in the room?",
      ],
      topVoters: ["Tobias Vance", "Nina Alvarez", "Grant Mireles"],
      dossier: null,
      appearances: [
        { id: "g-suster-ap1", showName: "This Week in Startups", title: "The state of LA venture", dateLabel: "Jul 2026", isOwnShow: false },
        { id: "g-suster-ap2", showName: "LA Venture", title: "What Upfront looks for", dateLabel: "Apr 2026", isOwnShow: false },
      ],
      nominationUrl: PODCAST_URL,
      isReal: false,
    },
    {
      id: "g-luckey",
      name: "Palmer Luckey",
      handle: "@palmerluckey",
      imageUrl: null,
      bio: "Founded Oculus and then Anduril; builds hardware in Southern California.",
      votes: 325,
      voteSources: [
        { label: "Your dLogos page", votes: 185 },
        { label: "Shares on X", votes: 72 },
        { label: "Vote widget on your site", votes: 42 },
        { label: "Direct links", votes: 26 },
      ],
      votesThisWeek: 20,
      votesTrend: [12, 13, 14, 15, 16, 17, 19, 20],
      questionsTrend: [2, 2, 3, 3, 3, 4, 4, 5],
      status: "new",
      topQuestions: [
        "Should a hardware founder build in LA or go where the supply chain is?",
        "What does a defence company owe the city it is built in?",
      ],
      topVoters: ["Halima Okafor", "Grant Mireles", "Wes Tanaka"],
      dossier: null,
      appearances: [
        { id: "g-luckey-ap1", showName: "Acquired", title: "Building hardware in Southern California", dateLabel: "Jun 2026", isOwnShow: false },
        { id: "g-luckey-ap2", showName: "This Week in Startups", title: "Manufacturing at home", dateLabel: "Feb 2026", isOwnShow: false },
      ],
      nominationUrl: PODCAST_URL,
      isReal: false,
    },
    {
      id: "g-nortman",
      name: "Kara Nortman",
      handle: "@karanortman",
      imageUrl: null,
      bio: "Investor and Angel City co-founder; built a category LA had no comparable for.",
      votes: 270,
      voteSources: [
        { label: "Your dLogos page", votes: 154 },
        { label: "Shares on X", votes: 59 },
        { label: "Vote widget on your site", votes: 35 },
        { label: "Direct links", votes: 22 },
      ],
      votesThisWeek: 17,
      votesTrend: [10, 11, 11, 12, 13, 14, 16, 17],
      questionsTrend: [1, 2, 2, 2, 3, 3, 4, 4],
      status: "scheduled",
      topQuestions: [
        "What does it take to fund a category nobody has a comparable for?",
        "How do you price a team when the market has never valued one?",
        "What does LA give a fund that Sand Hill Road cannot?",
      ],
      topVoters: ["Renata Cho", "Omar Silva", "Elena Marsh"],
      dossier: {
        summary:
          "Spent a decade in LA venture at Upfront before co-founding Angel City FC, then raised a fund built specifically around women's sport. One of the few investors in this city who has been on both sides of a market that did not exist until she priced it.",
        whyNow:
          "The recording is booked, and the questions already filed are about pricing an asset with no comparable, which is the problem half this audience has at their own seed round.",
        angles: [
          "Valuing a company in a market with no comparable transactions",
          "What LA institutions did and did not do when the club was raising",
          "Moving from investor to operator and back, and what each side gets wrong",
          "Where she thinks the women's-sport thesis is most likely to be wrong",
        ],
        recentWork: [
          "Monarch Collective, the fund built around women's sport",
          "Angel City FC, from founding to sale",
        ],
      },
      appearances: [
        { id: "g-nortman-ap1", showName: "LA Venture", title: "Pricing a market that does not exist", dateLabel: "Jul 2026", isOwnShow: false },
        { id: "g-nortman-ap2", showName: "The Twenty Minute VC", title: "Raising a first fund", dateLabel: "Jan 2026", isOwnShow: false },
      ],
      nominationUrl: PODCAST_URL,
      isReal: false,
    },
    {
      id: "g-ohanian",
      name: "Alexis Ohanian",
      handle: "@alexisohanian",
      imageUrl: null,
      bio: "Reddit co-founder; runs Seven Seven Six out of Marina del Rey.",
      votes: 215,
      voteSources: [
        { label: "Your dLogos page", votes: 123 },
        { label: "Shares on X", votes: 47 },
        { label: "Vote widget on your site", votes: 28 },
        { label: "Direct links", votes: 17 },
      ],
      votesThisWeek: 13,
      votesTrend: [7, 8, 8, 9, 10, 11, 12, 13],
      questionsTrend: [1, 1, 2, 2, 2, 3, 3, 4],
      status: "contacted",
      topQuestions: [
        "What did moving the fund to LA change about the deals you see?",
        "Where is community-led investing weakest?",
      ],
      topVoters: ["Grant Mireles", "Sunny Bhatt", "Nina Alvarez"],
      dossier: null,
      appearances: [
        { id: "g-ohanian-ap1", showName: "My First Million", title: "Why the fund is in LA", dateLabel: "May 2026", isOwnShow: false },
        { id: "g-ohanian-ap2", showName: "The Twenty Minute VC", title: "Community as a moat", dateLabel: "Mar 2026", isOwnShow: false },
      ],
      nominationUrl: PODCAST_URL,
      isReal: false,
    },
    {
      id: "g-dubin",
      name: "Michael Dubin",
      handle: "@michaeldubin",
      imageUrl: null,
      bio: "Founded Dollar Shave Club in Venice and sold it for a billion dollars.",
      votes: 175,
      voteSources: [
        { label: "Your dLogos page", votes: 100 },
        { label: "Shares on X", votes: 38 },
        { label: "Vote widget on your site", votes: 23 },
        { label: "Direct links", votes: 14 },
      ],
      votesThisWeek: 11,
      votesTrend: [6, 6, 7, 8, 8, 9, 10, 11],
      questionsTrend: [1, 1, 1, 2, 2, 2, 3, 3],
      status: "appeared",
      topQuestions: [
        "What did the Dollar Shave Club sale teach you about LA operators?",
        "Would you build a direct-to-consumer brand in this city again?",
      ],
      topVoters: ["Omar Silva", "Nina Alvarez", "Kofi Mensah"],
      dossier: {
        summary:
          "Built a consumer brand out of Venice on a video he wrote himself, and sold it for a billion dollars in 2016. The clearest LA exit of the last decade, and the one most often filed under luck rather than method.",
        whyNow:
          "The city keeps producing consumer companies and keeps failing to explain how. He is the person who can describe the method, and he has already sat in this chair once.",
        angles: [
          "What the video actually cost and what it replaced",
          "Why LA consumer exits get read as luck and Bay Area ones as playbooks",
          "What he would do differently with the same idea today",
        ],
        recentWork: [
          "Consumer brand investing and advising",
          "Published writing on direct-to-consumer economics",
        ],
      },
      appearances: [
        { id: "g-dubin-ap1", showName: "WeAreLATech", title: "The Venice exit, ten years on", dateLabel: "Jun 2026", isOwnShow: true },
        { id: "g-dubin-ap2", showName: "How I Built This", title: "Dollar Shave Club", dateLabel: "Apr 2026", isOwnShow: false },
      ],
      nominationUrl: PODCAST_URL,
      isReal: false,
    },
    {
      id: "g-ho",
      name: "Eva Ho",
      handle: "@evaho",
      imageUrl: null,
      bio: "Fika Ventures co-founder; writes the first cheque for LA seed companies.",
      votes: 145,
      voteSources: [
        { label: "Your dLogos page", votes: 83 },
        { label: "Shares on X", votes: 32 },
        { label: "Vote widget on your site", votes: 19 },
        { label: "Direct links", votes: 11 },
      ],
      votesThisWeek: 9,
      votesTrend: [4, 5, 6, 6, 7, 7, 8, 9],
      questionsTrend: [0, 1, 1, 1, 2, 2, 2, 3],
      status: "new",
      topQuestions: [
        "Why do LA founders still fly to Sand Hill Road to raise?",
        "What signal do LA seed funds systematically miss?",
      ],
      topVoters: ["Kofi Mensah", "Sunny Bhatt", "June Park"],
      dossier: null,
      appearances: [
        { id: "g-ho-ap1", showName: "LA Venture", title: "Writing the first cheque in LA", dateLabel: "Jul 2026", isOwnShow: false },
      ],
      nominationUrl: PODCAST_URL,
      isReal: false,
    },
    {
      id: "g-gross",
      name: "Bill Gross",
      handle: "@bill_gross",
      imageUrl: null,
      bio: "Idealab founder in Pasadena; has started more than 150 companies.",
      votes: 110,
      voteSources: [
        { label: "Your dLogos page", votes: 63 },
        { label: "Shares on X", votes: 24 },
        { label: "Vote widget on your site", votes: 14 },
        { label: "Direct links", votes: 9 },
      ],
      votesThisWeek: 7,
      votesTrend: [3, 4, 4, 5, 5, 6, 6, 7],
      questionsTrend: [0, 1, 1, 1, 1, 2, 2, 2],
      status: "contacted",
      topQuestions: [
        "Which Idealab company should have worked and did not?",
        "How do you kill an idea early without killing the team?",
      ],
      topVoters: ["Elena Marsh", "Wes Tanaka", "Tobias Vance"],
      dossier: null,
      appearances: [
        { id: "g-gross-ap1", showName: "Acquired", title: "Thirty years of Idealab", dateLabel: "May 2026", isOwnShow: false },
        { id: "g-gross-ap2", showName: "This Week in Startups", title: "Timing beats everything", dateLabel: "Feb 2026", isOwnShow: false },
      ],
      nominationUrl: PODCAST_URL,
      isReal: false,
    },
    {
      id: "g-draper",
      name: "Jesse Draper",
      handle: "@jessedraper",
      imageUrl: null,
      bio: "Halogen Ventures founder; invests in female-led consumer technology.",
      votes: 95,
      voteSources: [
        { label: "Your dLogos page", votes: 54 },
        { label: "Shares on X", votes: 21 },
        { label: "Vote widget on your site", votes: 12 },
        { label: "Direct links", votes: 8 },
      ],
      votesThisWeek: 6,
      votesTrend: [2, 3, 3, 4, 4, 4, 5, 6],
      questionsTrend: [0, 0, 1, 1, 1, 1, 2, 2],
      status: "new",
      topQuestions: [
        "What does a female-founder thesis look like once it is priced rather than promised?",
        "Which part of the LA consumer market is still underfunded?",
      ],
      topVoters: ["Kofi Mensah", "June Park", "Renata Cho"],
      dossier: null,
      appearances: [
        { id: "g-draper-ap1", showName: "LA Venture", title: "Halogen's consumer thesis", dateLabel: "Jun 2026", isOwnShow: false },
      ],
      nominationUrl: PODCAST_URL,
      isReal: false,
    },
    {
      id: "g-dayton",
      name: "Sky Dayton",
      handle: "@skydayton",
      imageUrl: null,
      bio: "Founded EarthLink at 23 and Boingo after it; one of LA's first internet builders.",
      votes: 80,
      voteSources: [
        { label: "Your dLogos page", votes: 46 },
        { label: "Shares on X", votes: 18 },
        { label: "Vote widget on your site", votes: 10 },
        { label: "Direct links", votes: 6 },
      ],
      votesThisWeek: 5,
      votesTrend: [1, 2, 2, 3, 3, 4, 4, 5],
      questionsTrend: [0, 0, 1, 1, 1, 1, 2, 2],
      status: "new",
      topQuestions: [
        "What did EarthLink get right about being early that people now forget?",
        "What would you tell a founder building infrastructure nobody is asking for yet?",
      ],
      topVoters: ["Wes Tanaka", "Halima Okafor", "June Park"],
      dossier: null,
      appearances: [
        { id: "g-dayton-ap1", showName: "This Week in Startups", title: "The first LA internet wave", dateLabel: "Mar 2026", isOwnShow: false },
      ],
      nominationUrl: PODCAST_URL,
      isReal: false,
    },
  ],

  // FICTIONAL. Every name, handle, email, count and amount below is invented.
  // Votes cap at 10 (one per nomination); at this scale the top fans lead on
  // shares, referrals and dollars instead.
  fans: [
    {
      id: "f-nina",
      name: "Nina Alvarez",
      handle: "@ninabuilds",
      email: "nina.alvarez@example.com",
      imageUrl: null,
      votes: 10, topics: 9, comments: 38, shares: 74, referrals: 21,
      boostsCents: 5000, pledgesCents: 42000,
      pledgeDetails: [
        { id: "f-nina-p1", dateLabel: "Jul 26", amountCents: 20000, nomination: "Evan Spiegel" },
        { id: "f-nina-p2", dateLabel: "Jun 14", amountCents: 14000, nomination: "Kara Nortman" },
        { id: "f-nina-p3", dateLabel: "May 02", amountCents: 8000, nomination: "Mark Suster" },
      ],
      boostDetails: [
        { id: "f-nina-b1", dateLabel: "Jul 12", amountCents: 2500, nomination: "Evan Spiegel" },
        { id: "f-nina-b2", dateLabel: "Jun 03", amountCents: 2500, nomination: "Palmer Luckey" },
      ],
      firstSeen: "Jan 2026",
      timeline: [
        { dateLabel: "Yesterday", text: "Voted for Mark Suster" },
        { dateLabel: "Jul 26", text: "Pledged $200 toward Evan Spiegel", ctaLabel: "Thank her", ctaPreview: "Nina, your $200 put the Spiegel request over its first rung. Thank you." },
        { dateLabel: "Jul 22", text: "Asked “What would make you move a company out of LA?”" },
        { dateLabel: "Jul 14", text: "Referred 6 new fans via her share link", ctaLabel: "Send a perk", ctaPreview: "Offer Nina early access to the next episode as a thank you for six referrals." },
        { dateLabel: "Jan 2026", text: "First vote: Evan Spiegel" },
      ],
    },
    {
      id: "f-omar",
      name: "Omar Silva",
      handle: "@omarsv",
      email: "omar.silva@example.com",
      imageUrl: null,
      votes: 10, topics: 6, comments: 27, shares: 55, referrals: 17,
      boostsCents: 2500, pledgesCents: 55000,
      pledgeDetails: [
        { id: "f-omar-p1", dateLabel: "Aug 02", amountCents: 15000, nomination: "Kara Nortman" },
        { id: "f-omar-p2", dateLabel: "Jun 21", amountCents: 25000, nomination: "Evan Spiegel" },
        { id: "f-omar-p3", dateLabel: "Apr 09", amountCents: 15000, nomination: "Michael Dubin" },
      ],
      boostDetails: [
        { id: "f-omar-b1", dateLabel: "Jun 30", amountCents: 2500, nomination: "Michael Dubin" },
      ],
      firstSeen: "Dec 2025",
      timeline: [
        { dateLabel: "5h ago", text: "Pledged $150 toward Kara Nortman", ctaLabel: "Thank him", ctaPreview: "Omar, your $150 makes you the largest backer of the Nortman request." },
        { dateLabel: "Jul 26", text: "Shared the Michael Dubin request on X (9 votes traced back)" },
        { dateLabel: "Jul 19", text: "Voted for Evan Spiegel" },
        { dateLabel: "Jun 30", text: "Commented on the Dubin episode announcement" },
        { dateLabel: "Dec 2025", text: "First vote: Sky Dayton" },
      ],
    },
    {
      id: "f-renata",
      name: "Renata Cho",
      handle: "@renatacho",
      email: "renata.cho@example.com",
      imageUrl: null,
      votes: 9, topics: 4, comments: 22, shares: 38, referrals: 12,
      boostsCents: 7500, pledgesCents: 28000,
      pledgeDetails: [
        { id: "f-renata-p1", dateLabel: "Jul 05", amountCents: 12000, nomination: "Kara Nortman" },
        { id: "f-renata-p2", dateLabel: "May 18", amountCents: 16000, nomination: "Evan Spiegel" },
      ],
      boostDetails: [
        { id: "f-renata-b1", dateLabel: "Jul 20", amountCents: 2500, nomination: "Kara Nortman" },
        { id: "f-renata-b2", dateLabel: "Apr 27", amountCents: 5000, nomination: "Evan Spiegel" },
      ],
      firstSeen: "Feb 2026",
      timeline: [
        { dateLabel: "2h ago", text: "Voted for Evan Spiegel" },
        { dateLabel: "Jul 20", text: "Boosted the Kara Nortman request by $25" },
        { dateLabel: "Jul 08", text: "Commented on the Spiegel request" },
        { dateLabel: "Feb 2026", text: "First vote: Kara Nortman" },
      ],
    },
    {
      id: "f-tobias",
      name: "Tobias Vance",
      handle: "@tobyvance",
      email: "tobias.vance@example.com",
      imageUrl: null,
      votes: 8, topics: 12, comments: 41, shares: 26, referrals: 7,
      boostsCents: 0, pledgesCents: 18000,
      pledgeDetails: [
        { id: "f-tobias-p1", dateLabel: "Jul 21", amountCents: 6000, nomination: "Mark Suster" },
        { id: "f-tobias-p2", dateLabel: "Mar 30", amountCents: 12000, nomination: "Palmer Luckey" },
      ],
      boostDetails: [],
      firstSeen: "Dec 2025",
      timeline: [
        { dateLabel: "9h ago", text: "Asked “What does a seed round in LA actually cost you in equity?”", ctaLabel: "Answer on air", ctaPreview: "Mark this question to be read out in the next Suster episode, crediting Tobias." },
        { dateLabel: "Jul 21", text: "Pledged $60 toward Mark Suster" },
        { dateLabel: "Jul 11", text: "Left 4 comments on the Suster request" },
        { dateLabel: "Dec 2025", text: "First vote: Palmer Luckey" },
      ],
    },
    {
      id: "f-halima",
      name: "Halima Okafor",
      handle: "@halimaok",
      email: "halima.okafor@example.com",
      imageUrl: null,
      votes: 8, topics: 3, comments: 18, shares: 31, referrals: 14,
      boostsCents: 3000, pledgesCents: 0,
      pledgeDetails: [],
      boostDetails: [
        { id: "f-halima-b1", dateLabel: "Jun 11", amountCents: 3000, nomination: "Palmer Luckey" },
      ],
      firstSeen: "Mar 2026",
      timeline: [
        { dateLabel: "Yesterday", text: "Shared the Palmer Luckey request on X", ctaLabel: "Reshare it", ctaPreview: "Quote Halima’s post from the show account so her network sees you saw it." },
        { dateLabel: "Jul 18", text: "Referred 5 new fans via her share link" },
        { dateLabel: "Jul 02", text: "Voted for Sky Dayton" },
        { dateLabel: "Mar 2026", text: "First vote: Palmer Luckey" },
      ],
    },
    {
      id: "f-grant",
      name: "Grant Mireles",
      handle: "@grantmireles",
      email: "grant.mireles@example.com",
      imageUrl: null,
      votes: 7, topics: 2, comments: 11, shares: 22, referrals: 6,
      boostsCents: 9000, pledgesCents: 12500,
      pledgeDetails: [
        { id: "f-grant-p1", dateLabel: "Jul 12", amountCents: 5000, nomination: "Palmer Luckey" },
        { id: "f-grant-p2", dateLabel: "Jun 08", amountCents: 7500, nomination: "Alexis Ohanian" },
      ],
      boostDetails: [
        { id: "f-grant-b1", dateLabel: "Jul 16", amountCents: 2000, nomination: "Mark Suster" },
        { id: "f-grant-b2", dateLabel: "Feb 22", amountCents: 7000, nomination: "Palmer Luckey" },
      ],
      firstSeen: "Feb 2026",
      timeline: [
        { dateLabel: "Jul 28", text: "Voted for Palmer Luckey" },
        { dateLabel: "Jul 16", text: "Boosted the Suster request by $20" },
        { dateLabel: "Jun 28", text: "Shared the show page on LinkedIn" },
        { dateLabel: "Feb 2026", text: "First vote: Palmer Luckey" },
      ],
    },
    {
      id: "f-sunny",
      name: "Sunny Bhatt",
      handle: "@sunnybhatt",
      email: "sunny.bhatt@example.com",
      imageUrl: null,
      votes: 6, topics: 7, comments: 24, shares: 18, referrals: 5,
      boostsCents: 0, pledgesCents: 9000,
      pledgeDetails: [
        { id: "f-sunny-p1", dateLabel: "Jul 23", amountCents: 4000, nomination: "Eva Ho" },
        { id: "f-sunny-p2", dateLabel: "May 29", amountCents: 5000, nomination: "Alexis Ohanian" },
      ],
      boostDetails: [],
      firstSeen: "Apr 2026",
      timeline: [
        { dateLabel: "Jul 28", text: "Started following the show" },
        { dateLabel: "Jul 23", text: "Pledged $40 toward Eva Ho" },
        { dateLabel: "Jul 05", text: "Asked “Does an LA founder still need a Bay Area lead investor?”" },
        { dateLabel: "Apr 2026", text: "First vote: Eva Ho" },
      ],
    },
    {
      id: "f-elena",
      name: "Elena Marsh",
      handle: "@elenamarsh",
      email: "elena.marsh@example.com",
      imageUrl: null,
      votes: 5, topics: 1, comments: 8, shares: 14, referrals: 4,
      boostsCents: 1500, pledgesCents: 6500,
      pledgeDetails: [
        { id: "f-elena-p1", dateLabel: "Jul 17", amountCents: 2500, nomination: "Bill Gross" },
        { id: "f-elena-p2", dateLabel: "Jun 25", amountCents: 4000, nomination: "Eva Ho" },
      ],
      boostDetails: [
        { id: "f-elena-b1", dateLabel: "Jun 25", amountCents: 1500, nomination: "Kara Nortman" },
      ],
      firstSeen: "Jun 2026",
      timeline: [
        { dateLabel: "Jul 24", text: "Voted for Bill Gross" },
        { dateLabel: "Jul 17", text: "Pledged $25 toward Bill Gross" },
        { dateLabel: "Jun 2026", text: "First vote: Kara Nortman" },
      ],
    },
    {
      id: "f-kofi",
      name: "Kofi Mensah",
      handle: null,
      email: "kofi.mensah@example.com",
      imageUrl: null,
      votes: 5, topics: 5, comments: 16, shares: 11, referrals: 3,
      boostsCents: 0, pledgesCents: 5000,
      pledgeDetails: [
        { id: "f-kofi-p1", dateLabel: "Jul 09", amountCents: 2000, nomination: "Jesse Draper" },
        { id: "f-kofi-p2", dateLabel: "Apr 30", amountCents: 3000, nomination: "Sky Dayton" },
      ],
      boostDetails: [],
      firstSeen: "Apr 2026",
      timeline: [
        { dateLabel: "Jul 27", text: "Asked “Why do LA founders still fly to Sand Hill Road to raise?”" },
        { dateLabel: "Jul 22", text: "Pledged $20 toward Jesse Draper" },
        { dateLabel: "Apr 2026", text: "First vote: Jesse Draper" },
      ],
    },
    {
      id: "f-wes",
      name: "Wes Tanaka",
      handle: "@westanaka",
      email: "wes.tanaka@example.com",
      imageUrl: null,
      votes: 4, topics: 2, comments: 9, shares: 8, referrals: 2,
      boostsCents: 2000, pledgesCents: 3500,
      pledgeDetails: [
        { id: "f-wes-p1", dateLabel: "Jul 12", amountCents: 1500, nomination: "Bill Gross" },
        { id: "f-wes-p2", dateLabel: "Jun 08", amountCents: 2000, nomination: "Jesse Draper" },
      ],
      boostDetails: [
        { id: "f-wes-b1", dateLabel: "May 19", amountCents: 2000, nomination: "Evan Spiegel" },
      ],
      firstSeen: "May 2026",
      timeline: [
        { dateLabel: "Jul 25", text: "Shared the show page in a founders newsletter" },
        { dateLabel: "Jul 12", text: "Pledged $15 toward Bill Gross" },
        { dateLabel: "May 2026", text: "First vote: Bill Gross" },
      ],
    },
    {
      id: "f-june",
      name: "June Park",
      handle: "@junepark",
      email: "june.park@example.com",
      imageUrl: null,
      votes: 3, topics: 1, comments: 5, shares: 5, referrals: 1,
      boostsCents: 1000, pledgesCents: 0,
      pledgeDetails: [],
      boostDetails: [
        { id: "f-june-b1", dateLabel: "Jul 03", amountCents: 1000, nomination: "Eva Ho" },
      ],
      firstSeen: "Jul 2026",
      timeline: [
        { dateLabel: "Jul 21", text: "Started following the show" },
        { dateLabel: "Jul 15", text: "Voted for Eva Ho" },
        { dateLabel: "Jul 2026", text: "First vote: Jesse Draper" },
      ],
    },
    {
      // The other ~4,189 fans, rolled up. Its columns are what make the fan
      // table sum to the real totals; it is not ranked or scored, because a
      // bucket of four thousand people is not a leaderboard position.
      id: "f-anon",
      name: "Anonymous supporters",
      handle: null,
      email: "",
      imageUrl: null,
      votes: 2325, topics: 210, comments: 480, shares: 320, referrals: 74,
      boostsCents: 86500, pledgesCents: 444500,
      pledgeDetails: [],
      boostDetails: [],
      firstSeen: "Dec 2025",
      timeline: [],
      isAnonymous: true,
    },
  ],

  // Real dLogos causes (ids + names from GET /api/v2/pledge-causes).
  // The one-clause missions are ours — the API returns description: null.
  //
  // v4: `orgs` — REAL nonprofits, pulled 2026-08-05 from the every.org partner
  // API with the app's own key (the same directory `lib/pledging/every.ts`
  // reads and `verified_organizations` mirrors). Name, profile URL and logo are
  // every.org's; the only edit is the logo's Cloudinary transform, widened from
  // the API's w_24 thumbnail to w_96 so it survives a retina render. Nothing
  // here is invented: inventing a charity would be the one lie a screen about
  // where money goes cannot carry.
  //
  // v2: `verified` (certified dLogos partner), the host's `why`, and the org's
  // own posts about the show. Post-driven figures are FICTIONAL but bounded:
  // Σ newFans across every post (179) sits under the 90d new-fan count (410),
  // Σ visitors (2,400) under 90d page views, and Σ pledged ($500) under
  // committed. Campaign names on posts are real rows in `guests`.
  causes: [
    {
      id: "55e1eb92-b8ed-40c7-b745-9c19f221b4db", name: "Open source education",
      mission: "free, openly licensed course material for anyone",
      orgs: [
        { name: "Khan Academy", url: "https://www.every.org/khan-academy", logoUrl: everyOrgLogo("faja_profile/k03uzk9k9yj2ancqoelm") },
        { name: "Wikimedia Foundation", url: "https://www.every.org/wikimediafoundation", logoUrl: everyOrgLogo("profile_pics/mfyks8bndfkpbdoswgea") },
        { name: "freeCodeCamp", url: "https://www.every.org/free-code-camp", logoUrl: everyOrgLogo("faja_profile/pxibpm0nfxzbbfzudkdr") },
        { name: "Creative Commons", url: "https://www.every.org/creative-commons", logoUrl: everyOrgLogo("profile_pics/billa9wtrshbohnlzdd0") },
      ],
      verified: true,
      why: "Nearly everyone I interview learned to build from something somebody else published for free. This city has plenty of people who would be in tech already if the first course had not cost money.",
      videoRecorded: false,
      posts: [
        { id: "cp-ose1", dateLabel: "Apr 24", platform: "X", text: "WeAreLATech just sent us the pledges from its Michael Dubin episode. That funds a full semester of openly licensed material. Thank you to everyone who backed it.", campaign: "Michael Dubin", visitors: 820, newFans: 62, pledgedCents: 18000 },
        { id: "cp-ose2", dateLabel: "Jun 11", platform: "Instagram", text: "If you want the next one to happen, the request is open. Espree's audience is deciding who she talks to next.", campaign: "Evan Spiegel", visitors: 540, newFans: 41, pledgedCents: 11500 },
        { id: "cp-ose3", dateLabel: "Jul 19", platform: "LinkedIn", text: "Most founders we meet taught themselves. Mark Suster explaining what a first round really costs, on a show anyone can listen to for free, is the same idea.", campaign: "Mark Suster", visitors: 310, newFans: 24, pledgedCents: 6000 },
      ],
    },
    {
      id: "9fe3331a-82fa-4db5-9b2c-1ef0a61724c1", name: "Scientific research",
      mission: "early-stage research that struggles to get funded",
      orgs: [
        { name: "Society for Science", url: "https://www.every.org/societyforscience", logoUrl: everyOrgLogo("faja_profile/d43d568wm9iofvnd3iqo") },
        { name: "Science Buddies", url: "https://www.every.org/science-buddies", logoUrl: everyOrgLogo("faja_profile/nwgexk0ggxhqicpzky62") },
      ],
      verified: true,
      why: "Half the hardware companies in this city are built on work that nearly did not get funded. Backing the research end is the cheapest way I know to keep that pipeline open.",
      videoRecorded: true,
      posts: [
        { id: "cp-sr1", dateLabel: "May 06", platform: "X", text: "A podcast audience just funded three months of a postdoc's work. WeAreLATech's listeners decided that, not a foundation.", campaign: "Palmer Luckey", visitors: 470, newFans: 33, pledgedCents: 9500 },
        { id: "cp-sr2", dateLabel: "Jul 02", platform: "LinkedIn", text: "The Kara Nortman request on this show is the clearest public argument for funding work with no comparable that we have seen this year.", campaign: "Kara Nortman", visitors: 260, newFans: 19, pledgedCents: 5000 },
      ],
    },
    {
      id: "cde11551-a53c-4d96-b594-562a4e297734", name: "AI safety research",
      mission: "independent work on making advanced AI systems controllable",
      orgs: [
        { name: "Center for AI Safety", url: "https://www.every.org/centerforaisafety", logoUrl: everyOrgLogo("profile_pics/xj3tt9jzlxxo6q5fj4we") },
        { name: "Machine Intelligence Research Institute", url: "https://www.every.org/miri", logoUrl: everyOrgLogo("profile_pics/jryeqfpmyj3yefniqjdk") },
      ],
      verified: true, why: null, videoRecorded: false, posts: [],
    },
    {
      id: "39a22b04-b6db-433a-b51a-ac1d4189debe", name: "Mental health access",
      mission: "therapy and crisis support for people who can't afford it",
      orgs: [
        { name: "NAMI", url: "https://www.every.org/nami", logoUrl: everyOrgLogo("profile_pics/y1zosccknvalrlwkdv5r") },
        { name: "Crisis Text Line", url: "https://www.every.org/crisis-text-line", logoUrl: everyOrgLogo("profile_pics/pikfmvwuargj6f1dkfi4") },
      ],
      verified: true, why: null, videoRecorded: false, posts: [],
    },
    {
      id: "27a066d4-f097-4d41-92f7-c040d34606c5", name: "Free speech advocacy",
      mission: "legal defence for journalists and open inquiry",
      orgs: [
        { name: "Electronic Frontier Foundation", url: "https://www.every.org/eff", logoUrl: everyOrgLogo("faja_profile/y8fhgkj9yzfln60ssjfn") },
        { name: "Freedom of the Press Foundation", url: "https://www.every.org/freedom-of-the-press-foundation", logoUrl: everyOrgLogo("profile_pics/ps6t8s2kvq8j2dqycw2v") },
      ],
      verified: false, why: null, videoRecorded: false, posts: [],
    },
    {
      id: "099fa9c9-ca56-4892-8d7f-1f00b84a8cf1", name: "Climate & clean energy",
      mission: "deployment of clean firm power and grid capacity",
      orgs: [
        { name: "Clean Air Task Force", url: "https://www.every.org/cleanaircatf", logoUrl: everyOrgLogo("faja_profile/uqm96xaxu1w7mvyoi4hp") },
        { name: "Carbon180", url: "https://www.every.org/carbon180", logoUrl: everyOrgLogo("profile_pics/yqmdokygvmt3p5st8d7i") },
        { name: "Project Drawdown", url: "https://www.every.org/drawdown", logoUrl: everyOrgLogo("faja_profile/pexswsxmfnhheqyli3kr") },
      ],
      verified: false, why: null, videoRecorded: false, posts: [],
    },
  ],
  selectedCauseIds: [
    "55e1eb92-b8ed-40c7-b745-9c19f221b4db",
    "9fe3331a-82fa-4db5-9b2c-1ef0a61724c1",
  ],

  // MOCK. Causes dLogos would propose, labeled illustrative where they render.
  // No figures: a suggestion that quotes a statistic invites a check we cannot
  // honour in a prototype.
  suggestedCauses: [
    { id: "sc-cs", name: "Computer science in schools", mission: "teachers, kit and curriculum for schools that have none", reason: "Every founder on your board says the same thing about how they started. This is that, upstream." },
    { id: "sc-founder", name: "Founder mental health", mission: "counselling for people running companies under pressure", reason: "Sits between the two causes you already fund, and your audience lives in it." },
    { id: "sc-housing", name: "Housing access", mission: "keeping people housed in the city they work in", reason: "The single thing your listeners name when they talk about leaving Los Angeles." },
  ],

  // MOCK. Cause areas a host can search at onboarding, in the same vocabulary
  // as `causes` (a field of work, not an organisation's brand) so the two lists
  // read as one. Nothing here duplicates a cause the show already carries; the
  // three that also appear under `suggestedCauses` are the same rows, since a
  // suggestion is a pointer into this directory rather than a separate object.
  // `orgs` follows the same rule as the causes above: real every.org rows or
  // an empty list. Six areas have none listed here, and they render without a
  // logo row rather than borrowing one — a mark against the wrong charity is
  // worse than no mark.
  beneficiaryDirectory: [
    { id: "bd-cs", name: "Computer science in schools", mission: "teachers, kit and curriculum for schools that have none", orgs: [
      { name: "DonorsChoose", url: "https://www.every.org/donorschoose", logoUrl: everyOrgLogo("profile_pics/q316r4dld8z6wq2zijfn") },
      { name: "Girls Who Code", url: "https://www.every.org/girls-who-code", logoUrl: everyOrgLogo("faja_profile/eztdbrvc566cl5usw80a") },
    ] },
    { id: "bd-founder", name: "Founder mental health", mission: "counselling for people running companies under pressure", orgs: [] },
    { id: "bd-housing", name: "Housing access", mission: "keeping people housed in the city they work in", orgs: [] },
    { id: "bd-apprentice", name: "Tech apprenticeships", mission: "paid routes into engineering for people without a degree", orgs: [
      { name: "Per Scholas", url: "https://www.every.org/perscholas", logoUrl: everyOrgLogo("faja_profile/kstn7heo5a8hpfmhjwbw") },
    ] },
    { id: "bd-digital", name: "Digital access", mission: "connectivity and devices for households that have neither", orgs: [] },
    { id: "bd-immigrant", name: "Immigrant founder support", mission: "legal and visa help for people starting companies here", orgs: [] },
    { id: "bd-water", name: "Clean water", mission: "wells, filtration, and the maintenance that keeps them running", orgs: [
      { name: "charity: water", url: "https://www.every.org/charitywater", logoUrl: everyOrgLogo("faja_profile/yj2eeoz96ypvdudhb5wk") },
    ] },
    { id: "bd-cancer", name: "Cancer research", mission: "trials that struggle to recruit and to fund themselves", orgs: [] },
    { id: "bd-libraries", name: "Public libraries", mission: "opening hours, books and staff in underfunded branches", orgs: [] },
    { id: "bd-wildfire", name: "Wildfire recovery", mission: "rebuilding for households that lost a home and its records", orgs: [] },
    { id: "bd-refugee", name: "Refugee resettlement", mission: "housing, language and work in the first year", orgs: [
      { name: "International Rescue Committee", url: "https://www.every.org/irc", logoUrl: everyOrgLogo("faja_profile/m4py1igjmt6ufvbkebzt") },
    ] },
    { id: "bd-youth", name: "Youth robotics", mission: "teams, parts and travel for schools priced out of the league", orgs: [] },
    { id: "bd-reentry", name: "Reentry employment", mission: "first jobs for people leaving prison, and the training before them", orgs: [] },
  ],

  // Host-authored rewards — the meeting-note decision that milestone rewards
  // are bespoke, not a platform-defined ladder. v2: a rung belongs either to
  // the show-wide ladder (null) or to one nomination, because a $10,000 rung
  // is unreachable for a request sitting at $60.
  milestones: [
    { id: "m1", thresholdCents: 250000, reward: "I'll give the campaign a shout-out in the next episode's intro", nominationId: null },
    { id: "m2", thresholdCents: 500000, reward: "I'll record a video reply to the top 5 fan questions", nominationId: null },
    { id: "m3", thresholdCents: 1000000, reward: "I'll personally invite the top-voted guest on camera", nominationId: null },
    { id: "m4", thresholdCents: 250000, reward: "I'll publish the question list before we record", nominationId: "g-spiegel" },
    { id: "m5", thresholdCents: 400000, reward: "I'll add a second hour and take fan questions live", nominationId: "g-spiegel" },
    { id: "m6", thresholdCents: 100000, reward: "I'll record at her office instead of the studio", nominationId: "g-nortman" },
    { id: "m7", thresholdCents: 175000, reward: "I'll release the full unedited recording to backers", nominationId: "g-nortman" },
  ],

  // Canned rewards, deliberately free of statistics: each rationale is a fact
  // about the reward itself, which is the one thing a suggestion can know.
  // Thresholds are NOT stored — they are derived per ladder at render time.
  suggestedMilestones: [
    { id: "sm-a", reward: "I'll read the top question on air and credit whoever filed it", rationale: "Costs nothing to promise, and names a real person in the episode." },
    { id: "sm-b", reward: "I'll open the recording to 10 backers in the room", rationale: "Redeemable once, so it stays scarce however far the campaign runs." },
    { id: "sm-c", reward: "I'll record a follow-up episode answering what the first one raised", rationale: "The only rung on this list that makes more show, rather than more access." },
  ],

  pledges: {
    committedCents: 624000,
    chargedCents: 118000,
    releasedCents: 34000,
    backers: 148,
  },

  // Per-nomination money and attention. Σ committedCents === 624,000 ===
  // pledges.committedCents; Σ chargedCents === 118,000 === pledges
  // .chargedCents; Σ pageViews (16,400) + socialImpressions.podcastPageViews
  // (8,200) === 24,600 === stats["90d"].pageViews. Every row sits at or above
  // what the NAMED fans put into it in their pledgeDetails/boostDetails; the
  // difference is the anonymous aggregate, which carries no detail rows.
  campaigns: [
    { guestId: "g-spiegel", guestName: "Evan Spiegel", committedCents: 186000, chargedCents: 34000, pageViews: 4600 },
    { guestId: "g-suster", guestName: "Mark Suster", committedCents: 128000, chargedCents: 24000, pageViews: 3200 },
    { guestId: "g-luckey", guestName: "Palmer Luckey", committedCents: 92000, chargedCents: 18000, pageViews: 2400 },
    { guestId: "g-nortman", guestName: "Kara Nortman", committedCents: 70000, chargedCents: 14000, pageViews: 1900 },
    { guestId: "g-ohanian", guestName: "Alexis Ohanian", committedCents: 52000, chargedCents: 10000, pageViews: 1450 },
    { guestId: "g-dubin", guestName: "Michael Dubin", committedCents: 38000, chargedCents: 7000, pageViews: 1100 },
    { guestId: "g-ho", guestName: "Eva Ho", committedCents: 25000, chargedCents: 5000, pageViews: 750 },
    { guestId: "g-gross", guestName: "Bill Gross", committedCents: 16000, chargedCents: 3500, pageViews: 500 },
    { guestId: "g-draper", guestName: "Jesse Draper", committedCents: 11000, chargedCents: 2000, pageViews: 320 },
    { guestId: "g-dayton", guestName: "Sky Dayton", committedCents: 6000, chargedCents: 500, pageViews: 180 },
  ],

  // The year, with releases attached to the moment that produced them. The
  // per-cause cards in the impact report are an aggregation of THIS array, so
  // the timeline and the cards cannot disagree: Σ releases === 34,000 ===
  // pledges.releasedCents. Every figure quoted in a detail line appears
  // somewhere else on the page (guest votes, backers, totalFans).
  impactMoments: [
    { id: "im1", dateLabel: "Feb 03", title: "The board opened", detail: "Ten guest requests, chosen by the audience instead of by a booker.", releases: [] },
    { id: "im2", dateLabel: "Mar 21", title: "The audience put real money behind a name", detail: "The Evan Spiegel request passed $1,000 pledged. It stands at $1,860 today.", releases: [] },
    { id: "im3", dateLabel: "Apr 22", title: "Michael Dubin recorded", detail: "175 people had voted for it. The first request on this board to become an episode.", releases: [] },
    {
      id: "im4", dateLabel: "Apr 30", title: "$340 distributed to causes",
      detail: "Every pledge charged so far has been passed on, minus the 5% platform fee listed on each receipt, split across the two causes selected at the time.",
      releases: [
        { causeId: "55e1eb92-b8ed-40c7-b745-9c19f221b4db", cents: 20000 },
        { causeId: "9fe3331a-82fa-4db5-9b2c-1ef0a61724c1", cents: 14000 },
      ],
    },
    { id: "im5", dateLabel: "Jun 18", title: "Kara Nortman said yes", detail: "The second request to convert. Recording is booked.", releases: [] },
    { id: "im6", dateLabel: "Jul 18", title: "148 backers", detail: "One listener in twenty-eight has now put money behind a conversation.", releases: [] },
  ],

  // Copy blocks the host can hand over verbatim. Every number in them is on
  // this page: 4,200 fans, 148 backers, $6,240 committed, $340 distributed,
  // 175 votes for Dubin, 2,400 votes cast across the board.
  impactCards: [
    { id: "ic-year", label: "The year in one line", body: "4,200 people listen to this show. 148 of them have put money behind a conversation that had not happened yet: $6,240 pledged, $340 already distributed to Open source education and Scientific research." },
    { id: "ic-dubin", label: "For the fans who backed Dubin", body: "175 of you asked for Michael Dubin. We recorded it on April 22. The pledges you made were charged and distributed to the two causes this show funds. You did that by voting." },
    { id: "ic-sponsor", label: "For a sponsor", body: "WeAreLATech picks its guests in public. 4,200 fans, 2,400 votes cast, $6,240 pledged to episodes that have not been recorded yet. A sponsor arrives before the conversation, not after it." },
  ],

  // FICTIONAL. Post counts are bounded by what the rest of the data implies:
  // 96 posts that tagged the show sits under the 192 shares in 90d.
  // podcastPageViews + Σ campaign pageViews === stats["90d"].pageViews.
  socialImpressions: {
    ownPosts: 22,
    ownImpressions: 41000,
    taggedPosts: 96,
    taggedImpressions: 23800,
    podcastPageViews: 8200,
  },

  // The money explainer. Written to the pledge vocabulary rules: pledged is
  // never raised, committed is never escrowed, distributed to is never we donate,
  // the 5% fee is always listed separately, and there is no deductibility claim.
  moneyFaq: [
    {
      id: "faq-pledge",
      question: "What is a pledge?",
      answer: [
        "A commitment, not a payment. Your fan authorises an amount against a specific guest request and is charged only if that episode happens.",
        "Until then the money is theirs. Nothing sits in an account of ours with their name on it.",
      ],
    },
    {
      id: "faq-boost",
      question: "What is a boost, and how is it different?",
      answer: [
        "A boost is charged today. It buys attention for a campaign: placement on dLogos and in the newsletter, so more people see the request and vote.",
        "A boost is spent on reach. It is never distributed to a cause, and it is not conditional on anything happening.",
      ],
    },
    {
      id: "faq-episode",
      question: "What happens when an episode actually happens?",
      answer: [
        "The pledges for that request are charged. dLogos takes a 5% platform fee, listed separately on every receipt.",
        "The rest is distributed to the causes you selected. Fans can see which causes before they pledge.",
      ],
    },
    {
      id: "faq-never",
      question: "What if the episode never happens?",
      answer: [
        "Nothing is charged. The commitment lapses and your fan keeps their money.",
        "That is the whole reason the wording is charged only if the episode happens.",
      ],
    },
    {
      id: "faq-show",
      question: "What does the show earn from this?",
      answer: [
        "From pledges, nothing. Pledges are distributed to the causes you chose, minus the 5% fee.",
        "Sponsorship is the part that pays the show, and it is arranged in the Sponsors tab. Keeping the two separate is what makes the pledge number believable to your audience.",
      ],
    },
    {
      id: "faq-visible",
      question: "What do fans see?",
      answer: [
        "The pledged total, the number of backers, your milestone ladder and the causes.",
        "A pledge and its amount are visible to everyone, including you, unless the fan chooses to appear as an anonymous supporter.",
      ],
    },
    {
      id: "faq-tax",
      question: "Is a pledge tax deductible?",
      answer: [
        "We make no claim either way. A pledge is a payment to dLogos, which is then distributed to the cause.",
        "Anyone who needs a deduction should give to the cause directly and treat that as a separate act.",
      ],
    },
  ],

  // v2: every row states WHO it is for. A booked guest (scheduled or appeared)
  // gets `guest` — these are questions Rich will put to a person. An open
  // request gets `nomination` — the question rides that campaign's page. No
  // guest at all gets `host` — the audience is asking Rich directly.
  // `discussion` is a subset of `comments` (never longer), and no comment can
  // out-upvote the topic it sits under.
  // Hand-written, and about the rows below it: the Topics summary reads this
  // out verbatim, so it has to be re-read whenever the board changes.
  topicsInsight:
    "The argument is about where to build. The two most upvoted questions both ask someone who stayed in Los Angeles to account for the decision, and the loudest statement on the board says the city keeps exporting the credit for its own companies. Your audience is not asking for a pep talk. They are asking who will put numbers on it.",

  topics: [
    {
      id: "t1", type: "question", text: "What kept Snap in Los Angeles when every investor told you to move north?",
      guestName: "Evan Spiegel", target: { kind: "nomination", name: "Evan Spiegel" },
      upvotes: 310, comments: 28,
      voters: ["Renata Cho", "Nina Alvarez", "Tobias Vance", "Omar Silva"],
      discussion: [
        { id: "t1-c1", author: "Renata Cho", handle: "@renatacho", dateLabel: "Jul 28", text: "Ask him what it cost, not what it saved. Every founder here is told the same thing and nobody has published the bill.", upvotes: 62 },
        { id: "t1-c2", author: "Tobias Vance", handle: "@tobyvance", dateLabel: "Jul 24", text: "The interesting part is hiring. You can raise from anywhere now. You still cannot hire a staff engineer from anywhere.", upvotes: 44 },
        { id: "t1-c3", author: "Omar Silva", handle: "@omarsv", dateLabel: "Jul 19", text: "Push on whether he would make the same call starting today, with the office lease market where it is.", upvotes: 27 },
      ],
      state: "featured",
    },
    {
      id: "t2", type: "question", text: "What does a seed round in LA actually cost you in equity?",
      guestName: "Mark Suster", target: { kind: "nomination", name: "Mark Suster" },
      upvotes: 264, comments: 22,
      voters: ["Tobias Vance", "Nina Alvarez", "Grant Mireles"],
      discussion: [
        { id: "t2-c1", author: "Tobias Vance", handle: "@tobyvance", dateLabel: "Today", text: "Nobody publishes real LA seed terms. Everyone quotes a Bay Area median and then wonders why their round looks bad.", upvotes: 71 },
        { id: "t2-c2", author: "Grant Mireles", handle: "@grantmireles", dateLabel: "Jul 26", text: "Would love the range too, not the average. The average hides the deals that actually get signed here.", upvotes: 38 },
      ],
      state: "normal",
    },
    {
      id: "t3", type: "statement", text: "Los Angeles keeps building the companies and exporting the credit for them.",
      guestName: null, target: { kind: "host", name: null },
      upvotes: 218, comments: 19,
      voters: ["Omar Silva", "Halima Okafor", "Grant Mireles"],
      discussion: [
        { id: "t3-c1", author: "Omar Silva", handle: "@omarsv", dateLabel: "Jul 30", text: "Espree is one of the few people who could say this without it reading as a complaint. That is why we are asking her.", upvotes: 55 },
        { id: "t3-c2", author: "Halima Okafor", handle: "@halimaok", dateLabel: "Jul 22", text: "A solo episode on this would do more than another guest agreeing with her.", upvotes: 31 },
      ],
      state: "normal",
    },
    {
      id: "t4", type: "question", text: "What does it take to fund a category nobody has a comparable for?",
      guestName: "Kara Nortman", target: { kind: "guest", name: "Kara Nortman" },
      upvotes: 186, comments: 15,
      voters: ["Renata Cho", "Omar Silva", "Elena Marsh"],
      discussion: [
        { id: "t4-c1", author: "Renata Cho", handle: "@renatacho", dateLabel: "Jul 29", text: "She has described the pitch before. What I want is the model she showed people who wanted a comparable and could not have one.", upvotes: 48 },
        { id: "t4-c2", author: "Elena Marsh", handle: "@elenamarsh", dateLabel: "Jul 21", text: "Recording is booked, so this is the one to get in the prep doc.", upvotes: 22 },
      ],
      state: "normal",
    },
    {
      id: "t5", type: "question", text: "Should a hardware founder build in LA or go where the supply chain is?",
      guestName: "Palmer Luckey", target: { kind: "nomination", name: "Palmer Luckey" },
      upvotes: 152, comments: 14,
      voters: ["Halima Okafor", "Grant Mireles", "Wes Tanaka"],
      discussion: [
        { id: "t5-c1", author: "Grant Mireles", handle: "@grantmireles", dateLabel: "Jun 30", text: "Espree answered this one in the June solo and it was the best 12 minutes of the year.", upvotes: 46 },
      ],
      state: "answered",
    },
    {
      id: "t6", type: "statement", text: "A consumer exit in LA gets filed as luck. The same exit in the Bay gets filed as a playbook.",
      guestName: "Michael Dubin", target: { kind: "guest", name: "Michael Dubin" },
      upvotes: 121, comments: 11,
      voters: ["Omar Silva", "Kofi Mensah"],
      discussion: [
        { id: "t6-c1", author: "Omar Silva", handle: "@omarsv", dateLabel: "Apr 24", text: "Covered in the Dubin episode and it reframed the whole thing for me.", upvotes: 34 },
      ],
      state: "answered",
    },
    {
      id: "t7", type: "question", text: "Why do LA founders still fly to Sand Hill Road to raise?",
      guestName: "Eva Ho", target: { kind: "nomination", name: "Eva Ho" },
      upvotes: 96, comments: 9,
      voters: ["Kofi Mensah", "Sunny Bhatt", "June Park"],
      discussion: [
        { id: "t7-c1", author: "Kofi Mensah", handle: null, dateLabel: "Jul 27", text: "Name one round she has seen priced better down here than up there. Everything else is a vibe.", upvotes: 29 },
        { id: "t7-c2", author: "Sunny Bhatt", handle: "@sunnybhatt", dateLabel: "Jul 15", text: "Second this. The travel cost never gets discussed either, and for a two-person team it is real money.", upvotes: 17 },
      ],
      state: "normal",
    },
    {
      id: "t8", type: "question", text: "What did moving the fund to LA change about the deals you see?",
      guestName: "Alexis Ohanian", target: { kind: "nomination", name: "Alexis Ohanian" },
      upvotes: 71, comments: 7,
      voters: ["Grant Mireles", "Sunny Bhatt", "Nina Alvarez"],
      discussion: [
        { id: "t8-c1", author: "Grant Mireles", handle: "@grantmireles", dateLabel: "Jul 27", text: "I have watched this argument help LA and I have watched it be used to sell a fund. Both belong in the answer.", upvotes: 24 },
        { id: "t8-c2", author: "Nina Alvarez", handle: "@ninabuilds", dateLabel: "Jul 12", text: "Ask him what he passes on now that he would have taken from an office in New York.", upvotes: 13 },
      ],
      state: "normal",
    },
    {
      id: "t9", type: "statement", text: "The unedited founder episodes are the ones people finish.",
      guestName: null, target: { kind: "host", name: null },
      upvotes: 42, comments: 6,
      voters: ["Nina Alvarez", "Elena Marsh", "June Park"],
      discussion: [
        { id: "t9-c1", author: "Nina Alvarez", handle: "@ninabuilds", dateLabel: "Jul 18", text: "The long ones are the ones I finish. Please do not tighten them.", upvotes: 15 },
      ],
      state: "normal",
    },
    {
      id: "t10", type: "question", text: "Can we get a full episode on what you'd tell yourself before the first pitch?",
      guestName: null, target: { kind: "host", name: null },
      upvotes: 18, comments: 3,
      voters: ["June Park"],
      discussion: [
        { id: "t10-c1", author: "June Park", handle: "@junepark", dateLabel: "Jul 20", text: "Selfishly asking because mine is in three weeks.", upvotes: 6 },
      ],
      state: "hidden",
    },
  ],

  // Mirrors the real podcast page's section vocabulary.
  pageSections: [
    { id: "hero", label: "Hero", visible: true },
    { id: "latest_episodes", label: "Latest episodes", visible: true },
    { id: "guest_requests", label: "Guest requests", visible: true },
    { id: "topics", label: "Topics & questions", visible: true },
    { id: "media", label: "Clips & highlights", visible: true },
    { id: "similar", label: "Similar podcasts", visible: false },
    { id: "supporters", label: "Supporters", visible: false },
  ],

  // All five reachable (HTTP 200, 2026-08-04) — see the provenance block. The
  // personal @espreedevora YouTube handle 404s, so the show handle is used.
  socialLinks: [
    { id: "s1", platform: "X", url: "https://twitter.com/wearelatech" },
    { id: "s2", platform: "YouTube", url: "https://www.youtube.com/@wearelatech" },
    { id: "s3", platform: "Instagram", url: "https://www.instagram.com/wearelatech" },
    { id: "s4", platform: "Apple Podcasts", url: "https://podcasts.apple.com/us/podcast/id922313515" },
    { id: "s5", platform: "Website", url: "https://wearelatech.com" },
  ],

  // OURS — prod has no hero copy for this show. Written to stay faithful to
  // the real feed description.
  heroTitle: "Help Espree Find LA's Next Great Founder",
  heroDescription:
    "Espree sits down with the founders, investors and builders making Los Angeles a tech city. Tell her who belongs in the next chair, and what you want asked.",

  boostEnabled: true,
  pledgeEnabled: true,

  // MOCK. These people are real public figures; the heat scores, the sourced
  // lines and the suggestion itself are invented. Sources are shown per line
  // so the host can see what a claim would rest on, not to imply we pulled it.
  suggestedGuests: [
    {
      id: "sg-altman", name: "Sam Altman", handle: "@sama",
      bio: "Runs OpenAI; the person every founder is now building around or against.",
      heat: 93, heatMove: 7,
      overview: [
        { text: "Sets the release cadence half your listeners plan their roadmap on.", source: "Public product announcements, Jul 2026" },
        { text: "Reaches a broader audience than any other guest on this list.", source: "Cross-podcast audience overlap, 90d" },
      ],
      whyNow: [
        { text: "Nomination volume for him rose 38% across dLogos this month.", source: "dLogos nominations, 30d" },
        { text: "No long-form appearance on an LA show yet.", source: "Apple Podcasts category scan, Jul 2026" },
      ],
      angles: [
        { text: "What a solo founder in LA should not bother building now.", source: "Listener questions, 30d" },
        { text: "Where he thinks the model layer stops being a moat.", source: "Comparable episodes, Acquired" },
      ],
    },
    {
      id: "sg-karpathy", name: "Andrej Karpathy", handle: "@karpathy",
      bio: "Built Tesla's autopilot team; now teaches the field in public.",
      heat: 87, heatMove: 4,
      overview: [
        { text: "Publishes teaching material the way this audience already learns.", source: "Public courses, 2024 to 2026" },
        { text: "Spent years shipping from a Southern California office.", source: "Public employment history" },
      ],
      whyNow: [
        { text: "Your audience files more AI tooling questions than any other topic.", source: "Your topics tab, 90d" },
        { text: "The Luckey request shows the hardware appetite is already there.", source: "Your guest pipeline" },
      ],
      angles: [
        { text: "What a small team can still build that a lab cannot.", source: "Listener questions, 30d" },
        { text: "Which of his own public predictions he has since dropped.", source: "His published writing" },
      ],
    },
    {
      id: "sg-tan", name: "Garry Tan", handle: "@garrytan",
      bio: "Runs Y Combinator; argues in public about where founders should live.",
      heat: 82, heatMove: 9,
      overview: [
        { text: "Publicly campaigns on city policy as a founder issue.", source: "Public posts, 2026" },
        { text: "Directly contradicts the build-anywhere wing of this argument.", source: "Editorial read" },
      ],
      whyNow: [
        { text: "The where-to-build argument is the live one in LA right now.", source: "dLogos topic trend, 30d" },
        { text: "Pairs against Spiegel and Suster, both open on your board.", source: "Your guest pipeline" },
      ],
      angles: [
        { text: "Whether the case for one city survives remote hiring.", source: "Published critiques, 2025" },
        { text: "What an LA founder should copy from a Bay Area batch.", source: "Listener questions, 30d" },
      ],
    },
    {
      id: "sg-kunst", name: "Sarah Kunst", handle: "@sarahkunst",
      bio: "Cleo Capital founder; writes cheques into companies most funds skip.",
      heat: 75, heatMove: -2,
      overview: [
        { text: "Built the case that most seed diligence screens out its best deals.", source: "Published writing, 2018 to 2026" },
        { text: "Large following outside the podcast circuit.", source: "Cross-platform audience scan" },
      ],
      whyNow: [
        { text: "A third of your new fans this quarter are first-time founders.", source: "Your fan CRM, 90d" },
        { text: "No episode of yours covers raising without a warm intro.", source: "Your episode list" },
      ],
      angles: [
        { text: "What the seed diligence process still gets wrong.", source: "Published writing" },
        { text: "Where her own thesis is least settled.", source: "Comparable interviews" },
      ],
    },
  ],

  // MOCK drafts. Real fan rows from the CRM, invented prompts and wording.
  suggestedMessages: [
    { id: "sm1", dateLabel: "2h ago", fanId: "f-renata", fanName: "Renata Cho", reason: "Voted for Evan Spiegel two hours ago and has boosted twice this month.", draft: "Renata, you have put real weight behind the Spiegel request. It is now top of my list. Thank you." },
    { id: "sm2", dateLabel: "Jul 14", fanId: "f-nina", fanName: "Nina Alvarez", reason: "Six referrals in July, more than anyone else on the show.", draft: "Nina, six people found the show through your link last month. That is the single biggest thing anyone has done for us. Thank you." },
    { id: "sm3", dateLabel: "5h ago", fanId: "f-omar", fanName: "Omar Silva", reason: "Largest backer, pledged again this morning.", draft: "Omar, your pledge this morning makes you the largest backer of the Nortman request. I will tell you first when it is booked." },
    { id: "sm4", dateLabel: "9h ago", fanId: "f-tobias", fanName: "Tobias Vance", reason: "Files more questions than anyone; his latest is trending.", draft: "Tobias, your question about what a seed round really costs is the one I most want to ask. It is going in the prep doc." },
    { id: "sm5", dateLabel: "Jul 28", fanId: "f-sunny", fanName: "Sunny Bhatt", reason: "New follower who pledged within a week of arriving.", draft: "Sunny, you pledged within a week of finding the show. Welcome, and thank you for backing the Eva Ho request." },
  ],

  // MOCK public posts. Fictional accounts, written to read like the real thing.
  // Every author is a row in `fans`, so the wall and the CRM name the same
  // people. Each carries a canned reply in the host's voice, labeled on screen.
  wallPosts: [
    { id: "wp1", author: "Nina Alvarez", handle: "@ninabuilds", platform: "X", dateLabel: "Yesterday", text: "Three years of this show and it is still the only place LA founders get asked a real question. Voted for Spiegel. Go put your name on it.", suggestedReply: "Three years is longer than most of my guests have had their current job title. The Spiegel request is at 560 votes, and yours is one of them. Thank you, Nina." },
    { id: "wp2", author: "Halima Okafor", handle: "@halimaok", platform: "X", dateLabel: "Jul 30", text: "The Palmer Luckey request is 325 votes deep. This is what it looks like when an audience actually decides.", suggestedReply: "325 of you asked. I did not put that name on the board, you did. That is the whole point of doing it in public." },
    { id: "wp3", author: "Omar Silva", handle: "@omarsv", platform: "X", dateLabel: "Jul 28", text: "Pledged toward the Nortman episode. Charged only if it happens, and it goes to the causes the show picked. More of this please.", suggestedReply: "You are the largest backer of that one, Omar. Recording is booked, so your pledge is about to do what you asked it to." },
    { id: "wp4", author: "Tobias Vance", handle: "@tobyvance", platform: "Instagram", dateLabel: "Jul 24", text: "Filed my question about what a seed round in this city actually costs. If it gets asked on air I will never shut up about it.", suggestedReply: "It is in the prep doc under your name, Tobias. Start drafting the follow-up." },
    { id: "wp5", author: "Wes Tanaka", handle: "@westanaka", platform: "YouTube", dateLabel: "Jul 22", text: "Left this under the new episode: the page where you vote on the next guest is the most interesting thing in LA tech media right now.", suggestedReply: "Your newsletter sent 2 people to that page last month, Wes. They voted." },
  ],

  // MOCK. Names are rows in `fans`, so the perk ledger and the CRM cannot
  // disagree about who exists. The ask went to the top 40; these five are the
  // ones the tracker is holding open.
  videoAsks: [
    { id: "va1", fanId: "f-nina", name: "Nina Alvarez", askedOn: "Jul 18", delivered: true, deliveredOn: "Jul 19", perk: "sent" },
    { id: "va2", fanId: "f-omar", name: "Omar Silva", askedOn: "Jul 18", delivered: true, deliveredOn: "Jul 21", perk: "owed" },
    { id: "va3", fanId: "f-halima", name: "Halima Okafor", askedOn: "Jul 18", delivered: true, deliveredOn: "Jul 24", perk: "owed" },
    { id: "va4", fanId: "f-tobias", name: "Tobias Vance", askedOn: "Jul 18", delivered: false, deliveredOn: null, perk: "not earned" },
    { id: "va5", fanId: "f-renata", name: "Renata Cho", askedOn: "Jul 18", delivered: false, deliveredOn: null, perk: "not earned" },
  ],

  // REAL episodes — the 10 most recent from this show's live feed via prod's
  // GET /api/v2/podcasts/<id>/episodes-rss (2026-08-04). Titles, dates,
  // durations, per-episode artwork and audio URLs are all real; guest names
  // are read off the real titles (and, for ep1, the real description). EVERY
  // status below is FICTIONAL and host-private: transcribed / featured /
  // hidden / pinned, and the takeaway and chapter counts. `guestProfileUrl` is
  // null on every row: none of these ten guests resolves to a dLogos profile
  // (checked against GET /api/v2/profiles/search), so a link would 404.
  episodes: [
    {
      id: "ep1",
      title: "Elevating Self Worth and Choosing Yourself with Lihi Be",
      dateLabel: "Jul 29, 2026",
      duration: "1h 08m",
      guestName: "Lihi Benisty",
      guestProfileUrl: null,
      artworkUrl: "https://image.simplecastcdn.com/images/34588712-7ec6-47b2-a965-164426328961/f2d36048-1c61-4286-85b6-edb50fc8d19f/3000x3000/podcast_lihibenisty_losangeles_lihibe.jpg?aid=rss_feed",
      listenUrl: "https://afp-957321-injected.calisto.simplecastaudio.com/043e6fdf-3357-4933-ab4e-21f649d982d3/episodes/77d6c2f1-146b-4210-8444-558276738c85/audio/128/default.mp3?aid=rss_feed&awCollectionId=043e6fdf-3357-4933-ab4e-21f649d982d3&awEpisodeId=77d6c2f1-146b-4210-8444-558276738c85&feed=4CeTV2jT",
      takeaways: 11,
      chapters: 7,
      transcribed: false,
      featured: false,
      hidden: false,
    },
    {
      id: "ep2",
      title: "Part Two: Behind the Pause | Power of Choice: The Personal Side of the Podcast",
      dateLabel: "Jul 7, 2026",
      duration: "44m",
      guestName: null,
      guestProfileUrl: null,
      artworkUrl: "https://image.simplecastcdn.com/images/34588712-7ec6-47b2-a965-164426328961/926bcea1-2064-4f97-b436-273003d23a1b/3000x3000/00_part_two_behind_the_pause_the_personal_side_lessons_learned_v6.jpg?aid=rss_feed",
      listenUrl: "https://afp-957321-injected.calisto.simplecastaudio.com/043e6fdf-3357-4933-ab4e-21f649d982d3/episodes/ac5b19a2-3aec-44de-88fa-3da060cb4bf7/audio/128/default.mp3?aid=rss_feed&awCollectionId=043e6fdf-3357-4933-ab4e-21f649d982d3&awEpisodeId=ac5b19a2-3aec-44de-88fa-3da060cb4bf7&feed=4CeTV2jT",
      takeaways: 9,
      chapters: 6,
      transcribed: true,
      featured: false,
      hidden: false,
    },
    {
      id: "ep3",
      title: "Part One: Behind the Pause | Navigating Burnout and Boundaries: The Personal Side of the Podcast",
      dateLabel: "Jun 3, 2026",
      duration: "17m",
      guestName: null,
      guestProfileUrl: null,
      artworkUrl: "https://image.simplecastcdn.com/images/34588712-7ec6-47b2-a965-164426328961/465f41a1-d974-4004-9e9e-aac3b82889ad/3000x3000/podcast_art_behind_the_pause_the_personal_side_of_the_podcast_navigating_burnout_and_boundaries_v4.jpg?aid=rss_feed",
      listenUrl: "https://afp-957321-injected.calisto.simplecastaudio.com/043e6fdf-3357-4933-ab4e-21f649d982d3/episodes/f5be1ec1-92a8-4855-bf1c-13f85bdcc0db/audio/128/default.mp3?aid=rss_feed&awCollectionId=043e6fdf-3357-4933-ab4e-21f649d982d3&awEpisodeId=f5be1ec1-92a8-4855-bf1c-13f85bdcc0db&feed=4CeTV2jT",
      takeaways: 6,
      chapters: 4,
      transcribed: false,
      featured: false,
      hidden: false,
    },
    {
      id: "ep4",
      title: "Building Fast, Leading Thoughtfully: Clayton Lengel-Zigich on Frameworks, Fatherhood & Fast Launches",
      dateLabel: "Jun 13, 2025",
      duration: "43m",
      guestName: "Clayton Lengel-Zigich",
      guestProfileUrl: null,
      artworkUrl: "https://image.simplecastcdn.com/images/f1c47ec9-f1c5-4a25-9931-d6c41d67b068/bdbeb5a7-81fd-4027-add9-2e87d89c9d7c/3000x3000/wearelatech-clayton-20lengel-zigich-20cover.jpg?aid=rss_feed",
      listenUrl: "https://afp-957321-injected.calisto.simplecastaudio.com/043e6fdf-3357-4933-ab4e-21f649d982d3/episodes/d2a8d213-f00a-40ae-9db5-6f46a958ceed/audio/128/default.mp3?aid=rss_feed&awCollectionId=043e6fdf-3357-4933-ab4e-21f649d982d3&awEpisodeId=d2a8d213-f00a-40ae-9db5-6f46a958ceed&feed=4CeTV2jT",
      takeaways: 14,
      chapters: 9,
      transcribed: true,
      featured: true,
      hidden: false,
    },
    {
      id: "ep5",
      title: "Design Decisions: Launching Fast, Buying Smart Domains & Building Brands with Matt Farley",
      dateLabel: "Jun 11, 2025",
      duration: "41m",
      guestName: "Matt Farley",
      guestProfileUrl: null,
      artworkUrl: "https://image.simplecastcdn.com/images/f1c47ec9-f1c5-4a25-9931-d6c41d67b068/0ccf3b0f-83a9-48a7-93f7-d5e64cd3e91c/3000x3000/wearelatech-matt-20farley-cover-202-20-1.jpg?aid=rss_feed",
      listenUrl: "https://afp-957321-injected.calisto.simplecastaudio.com/043e6fdf-3357-4933-ab4e-21f649d982d3/episodes/d51f4141-d464-4f90-ace0-60df7e061294/audio/128/default.mp3?aid=rss_feed&awCollectionId=043e6fdf-3357-4933-ab4e-21f649d982d3&awEpisodeId=d51f4141-d464-4f90-ace0-60df7e061294&feed=4CeTV2jT",
      takeaways: 12,
      chapters: 8,
      transcribed: false,
      featured: false,
      hidden: false,
    },
    {
      id: "ep6",
      title: "Inside the Octopus Life with Dave Kang: Focus, Flow & Freedom",
      dateLabel: "Jun 9, 2025",
      duration: "40m",
      guestName: "Dave Kang",
      guestProfileUrl: null,
      artworkUrl: "https://image.simplecastcdn.com/images/f1c47ec9-f1c5-4a25-9931-d6c41d67b068/1ac99b31-c9e1-402d-b752-0e24264f8a95/3000x3000/wearelatech-dave-20kang-cover-202.jpg?aid=rss_feed",
      listenUrl: "https://afp-957321-injected.calisto.simplecastaudio.com/043e6fdf-3357-4933-ab4e-21f649d982d3/episodes/dd1b004a-8fd5-4100-ba98-4162f2e390c4/audio/128/default.mp3?aid=rss_feed&awCollectionId=043e6fdf-3357-4933-ab4e-21f649d982d3&awEpisodeId=dd1b004a-8fd5-4100-ba98-4162f2e390c4&feed=4CeTV2jT",
      takeaways: 10,
      chapters: 6,
      transcribed: false,
      featured: false,
      hidden: false,
    },
    {
      id: "ep7",
      title: "Indie Success: Daniel Vassallo's Small Bets Community Journey to $3.5M Acquisition",
      dateLabel: "Jun 6, 2025",
      duration: "1h 26m",
      guestName: "Daniel Vassallo",
      guestProfileUrl: null,
      artworkUrl: "https://image.simplecastcdn.com/images/34588712-7ec6-47b2-a965-164426328961/2be77c26-a58b-4651-ba62-3ad5d0bc8b01/3000x3000/wearelatech-daniel-20vassallo-cover.jpg?aid=rss_feed",
      listenUrl: "https://afp-957321-injected.calisto.simplecastaudio.com/043e6fdf-3357-4933-ab4e-21f649d982d3/episodes/2fac0648-fd67-4aa2-9059-ec1ea8a53d55/audio/128/default.mp3?aid=rss_feed&awCollectionId=043e6fdf-3357-4933-ab4e-21f649d982d3&awEpisodeId=2fac0648-fd67-4aa2-9059-ec1ea8a53d55&feed=4CeTV2jT",
      takeaways: 18,
      chapters: 12,
      transcribed: true,
      featured: false,
      hidden: false,
    },
    {
      id: "ep8",
      title: "Ryan Robinson of Right Blogger: Content Tools for Creators: WeAreLATech Startup Spotlight",
      dateLabel: "Apr 16, 2025",
      duration: "56m",
      guestName: "Ryan Robinson",
      guestProfileUrl: null,
      artworkUrl: "https://image.simplecastcdn.com/images/f1c47ec9-f1c5-4a25-9931-d6c41d67b068/7cd142f8-0463-457e-91ad-30ae2c53eb29/3000x3000/wearelatech-ryan-20robinson-cover.jpg?aid=rss_feed",
      listenUrl: "https://afp-957321-injected.calisto.simplecastaudio.com/043e6fdf-3357-4933-ab4e-21f649d982d3/episodes/3b668e55-7853-4e32-8904-a7780476c0bc/audio/128/default.mp3?aid=rss_feed&awCollectionId=043e6fdf-3357-4933-ab4e-21f649d982d3&awEpisodeId=3b668e55-7853-4e32-8904-a7780476c0bc&feed=4CeTV2jT",
      takeaways: 13,
      chapters: 8,
      transcribed: false,
      featured: false,
      hidden: false,
    },
    {
      id: "ep9",
      title: "The Unexpected Millionaire-Maker Model with Wefranch: WeAreLATech Startup Spotlight",
      dateLabel: "Apr 8, 2025",
      duration: "50m",
      guestName: "Wefranch",
      guestProfileUrl: null,
      artworkUrl: "https://image.simplecastcdn.com/images/e2ba52c8-39ae-4f99-8cb2-25e5bb6cbeef/1a3e09a8-0b25-452a-af9a-92f166cf1823/3000x3000/walt-gh-social-20promo-1-1-2022.jpg?aid=rss_feed",
      listenUrl: "https://afp-957321-injected.calisto.simplecastaudio.com/043e6fdf-3357-4933-ab4e-21f649d982d3/episodes/b683a5ba-2e1d-44d1-8306-f9176d37d748/audio/128/default.mp3?aid=rss_feed&awCollectionId=043e6fdf-3357-4933-ab4e-21f649d982d3&awEpisodeId=b683a5ba-2e1d-44d1-8306-f9176d37d748&feed=4CeTV2jT",
      takeaways: 8,
      chapters: 5,
      transcribed: false,
      featured: false,
      hidden: true,
    },
    {
      id: "ep10",
      title: "Stormy Jackson of Mayo Clinic: Commit To Taking Action: WeAreLATech Startup Spotlight",
      dateLabel: "Mar 31, 2025",
      duration: "54m",
      guestName: "Stormy Jackson",
      guestProfileUrl: null,
      artworkUrl: "https://image.simplecastcdn.com/images/f1c47ec9-f1c5-4a25-9931-d6c41d67b068/479f626e-95aa-4ede-8e75-58ae7b7a8fc0/3000x3000/wearelatech-stormy-20jackson-cover.jpg?aid=rss_feed",
      listenUrl: "https://afp-957321-injected.calisto.simplecastaudio.com/043e6fdf-3357-4933-ab4e-21f649d982d3/episodes/5567dd55-6191-4cf9-b82d-0240ee41bffe/audio/128/default.mp3?aid=rss_feed&awCollectionId=043e6fdf-3357-4933-ab4e-21f649d982d3&awEpisodeId=5567dd55-6191-4cf9-b82d-0240ee41bffe&feed=4CeTV2jT",
      takeaways: 15,
      chapters: 10,
      transcribed: false,
      featured: false,
      hidden: false,
    },
  ],

  // Rivian is this show's anchor sponsor (per Ankit's brief) and an LA-area EV
  // company, so it survives the reskin. Its wordmark is the real logo,
  // downloaded from Wikimedia Commons and served from our own /public — Public
  // domain, see the provenance block. The other three rows are DEMO: those
  // brands are real LA and LA-adjacent tech companies, the sponsorship
  // relationships are not, so they carry the "demo" chip and monogram tiles
  // rather than borrowed logos. Every `since` date is illustrative.
  // Every `deal` is ILLUSTRATIVE: the gross figures, dates and lengths are
  // invented at a plausible scale for a show this size. What is NOT invented is
  // the split: the platform's share is derived from feePct by dealSplit(), and
  // feePct is the one platform fee the rest of the product quotes (5%).
  sponsors: [
    {
      id: "sp-rivian",
      name: "Rivian",
      category: "EV / Automotive",
      since: "2024",
      logoSrc: "/prototypes/host-studio/rivian-wordmark.svg",
      isReal: true,
      status: "active",
      surfaces: ["Podcast page", "Evan Spiegel", "Kara Nortman"],
      notes: "Read live, never pre-recorded. They have asked to be on the hardware and mobility requests only.",
      relationship: {
        supported: ["Evan Spiegel", "Kara Nortman"],
        considering: ["Palmer Luckey"],
        invited: ["Mark Suster", "Alexis Ohanian"],
      },
      deal: {
        startedOn: "March 2024",
        lengthLabel: "29 months, renewed once",
        endedOn: null,
        grossCents: 4800000,
        feePct: 5,
      },
    },
    {
      id: "sp-servicetitan", name: "ServiceTitan", category: "Vertical software", since: "2025", logoSrc: null, isReal: false,
      status: "active",
      surfaces: ["Podcast page"],
      notes: null,
      relationship: {
        supported: ["Michael Dubin"],
        considering: ["Mark Suster", "Eva Ho"],
        invited: ["Bill Gross"],
      },
      deal: {
        startedOn: "January 2025",
        lengthLabel: "19 months, rolling",
        endedOn: null,
        grossCents: 2400000,
        feePct: 5,
      },
    },
    {
      id: "sp-whatnot", name: "Whatnot", category: "Live commerce", since: "2026", logoSrc: null, isReal: false,
      status: "active",
      surfaces: ["Eva Ho"],
      notes: null,
      relationship: { supported: [], considering: ["Eva Ho"], invited: ["Evan Spiegel"] },
      deal: {
        startedOn: "February 2026",
        lengthLabel: "6 months, first term",
        endedOn: null,
        grossCents: 900000,
        feePct: 5,
      },
    },
    {
      id: "sp-bird", name: "Bird", category: "Micromobility", since: "2025",
      logoSrc: null, isReal: false,
      status: "ended",
      surfaces: ["Podcast page", "Kara Nortman"],
      notes: "Ran through the winter series. Ended when their budget moved to city partnerships.",
      relationship: { supported: ["Kara Nortman"], considering: [], invited: ["Sky Dayton"] },
      deal: {
        startedOn: "May 2025",
        lengthLabel: "9 months, not renewed",
        endedOn: "February 2026",
        grossCents: 1200000,
        feePct: 5,
      },
    },
  ],

  // MOCK. Inbound offers: a brand asking to back ONE open request. These brands
  // are real and the offers are not, so every card carries the demo chip and no
  // relationship with any of them is implied. Each `nomination` is a real row in
  // `guests`, and no offer exceeds the largest signed deal above.
  sponsorProposals: [
    {
      id: "sp-prop-ring", brand: "Ring", category: "Smart home", nomination: "Evan Spiegel",
      offerCents: 350000,
      termLabel: "One campaign, read live, plus their name on the request page",
      note: "They want the consumer hardware block, and would send devices for the studio.",
      receivedOn: "Aug 1",
    },
    {
      id: "sp-prop-scopely", brand: "Scopely", category: "Mobile games", nomination: "Palmer Luckey",
      offerCents: 260000,
      termLabel: "One campaign, page placement only",
      note: "Asking whether the top questions can be published before the record.",
      receivedOn: "Jul 30",
    },
    {
      id: "sp-prop-miso", brand: "Miso Robotics", category: "Robotics", nomination: "Bill Gross",
      offerCents: 180000,
      termLabel: "One campaign, plus three clips cut from the episode",
      note: "Wants the Pasadena hardware audience specifically, and nothing else on the show.",
      receivedOn: "Jul 28",
    },
  ],

  // FICTIONAL. Moments inside REAL episodes. Each one DESCRIBES what happens
  // rather than quoting it: putting invented words in a real guest's mouth is
  // the one thing this prototype must not do. Exactly one is free to read; the
  // rest render blurred behind the premium unlock.
  clips: [
    {
      id: "cl-1", episodeId: "ep7", timestamp: "01:12:40", duration: "2m 10s",
      kind: "Socratic question",
      moment: "Espree asks what he would have to see to go back to a salary, then lets the silence run for eleven seconds before he answers.",
      premium: false,
    },
    {
      id: "cl-2", episodeId: "ep1", timestamp: "00:38:05", duration: "1m 44s",
      kind: "Emotionally intelligent response",
      moment: "A guest describes the week she stopped taking bookings, and the follow-up question is about her students rather than her income.",
      premium: true,
    },
    {
      id: "cl-3", episodeId: "ep4", timestamp: "00:28:22", duration: "3m 02s",
      kind: "Socratic question",
      moment: "A founder defends shipping in a week, and the question that tests it is one sentence long.",
      premium: true,
    },
    {
      id: "cl-4", episodeId: "ep8", timestamp: "00:41:18", duration: "2m 28s",
      kind: "Reframe",
      moment: "An argument about content tools turns into an argument about distribution, and the definition offered lands better than the demo did.",
      premium: true,
    },
    {
      id: "cl-5", episodeId: "ep10", timestamp: "00:35:56", duration: "4m 06s",
      kind: "Emotionally intelligent response",
      moment: "A guest talks about the year the plan did not work, and the room is given time rather than a next question.",
      premium: true,
    },
  ],

  // MOCK. The tools a show of this size already runs. Connected/not is
  // FICTIONAL except where the rest of this file already implies it: the feed
  // really is Simplecast-hosted (see every episode's artwork and audio URL),
  // the show really is on Apple (itunes_id 922313515), and X, Instagram and
  // YouTube are the three verified `socialLinks`. We host no third-party logo,
  // so every row renders as a monogram tile.
  integrations: [
    { id: "int-simplecast", name: "Simplecast", category: "Hosting", detail: "Read the feed, so new episodes appear here without a paste.", connected: true },
    { id: "int-spotify-creators", name: "Spotify for Creators", category: "Hosting", detail: "Host the feed there instead. Nothing moves until you say so.", connected: false },
    { id: "int-spotify", name: "Spotify", category: "Listening", detail: "Pull plays and chart position next to the votes on each request.", connected: true },
    { id: "int-apple", name: "Apple Podcasts", category: "Listening", detail: "Pull ratings and reviews into the wall of love.", connected: true },
    { id: "int-x", name: "X", category: "Social", detail: "Post from the show account, and count posts that tag it.", connected: true },
    { id: "int-instagram", name: "Instagram", category: "Social", detail: "Schedule clips and read the comments that name a guest.", connected: true },
    { id: "int-youtube", name: "YouTube", category: "Social", detail: "Match a clip to the request it argues for.", connected: true },
    { id: "int-linkedin", name: "LinkedIn", category: "Social", detail: "Post a request where the founders and investors on it already are.", connected: false },
    { id: "int-tiktok", name: "TikTok", category: "Social", detail: "Schedule short clips and read what they drove.", connected: false },
    { id: "int-gmail", name: "Gmail", category: "Outreach", detail: "Send guest outreach from your own address, and track the reply.", connected: false },
    { id: "int-resend", name: "Resend", category: "Outreach", detail: "Send the fan messages you schedule here.", connected: false },
    { id: "int-mailchimp", name: "Mailchimp", category: "Outreach", detail: "Sync your fan list to the newsletter you already send.", connected: false },
    { id: "int-notion", name: "Notion", category: "Records", detail: "Write prep docs into the page your producer already opens.", connected: false },
    { id: "int-airtable", name: "Airtable", category: "Records", detail: "Mirror the guest pipeline into the base you plan from.", connected: false },
  ],

  // MOCK. Who to tell about a request before it records, and what to put out
  // while it is live. The two fans named here are rows in `fans`, and their
  // reasons restate figures from those rows rather than new ones.
  gtmCatalysts: [
    { id: "gc-newsletter", name: "Nadia Vance", role: "Writes an LA startup newsletter", why: "Her readers are the ones filing the fundraising questions on this request." },
    { id: "gc-community", name: "Ivan Serrano", role: "Runs a Santa Monica founders meetup", why: "One post to the group puts the request in front of people who are raising now." },
    { id: "gc-operator", name: "Dr. Lena Ostrowski", role: "Angel investor and former operator", why: "An investor saying it matters travels further than the show saying it." },
    { id: "gc-renata", name: "Renata Cho", role: "Fan, 38 shares to date", why: "She has shared this request before and asked for it by name." },
    { id: "gc-grant", name: "Grant Mireles", role: "Fan, $90 boosted across three requests", why: "He tells people when he puts money behind something." },
  ],

  gtmTimeline: [
    { id: "gt-4w", when: "T-4 weeks", asset: "Cut a clip from a past episode on the same argument", detail: "Gives people a reason to reach the request page before it is news." },
    { id: "gt-2w", when: "T-2 weeks", asset: "Post the top three questions and ask which one to lead with", detail: "The people who answer are the ones who show up when it airs." },
    { id: "gt-launch", when: "Launch week", asset: "Publish the wall of love, with names", detail: "Other listeners asking is what moves the ones who have not." },
    { id: "gt-live", when: "Live", asset: "Post the milestone the campaign crossed", detail: "Closes the loop for everyone who voted, and it is the post that gets reshared." },
  ],

  // MOCK. Illustrative matches for the sponsor-network pitch — no relationship
  // with any of these brands is implied, and no brand asset is used.
  sponsorNetwork: [
    { id: "ns-ring", name: "Ring", category: "Smart home", matchPct: 93 },
    { id: "ns-scopely", name: "Scopely", category: "Mobile games", matchPct: 90 },
    { id: "ns-fabletics", name: "Fabletics", category: "Direct-to-consumer", matchPct: 86 },
    { id: "ns-miso", name: "Miso Robotics", category: "Robotics", matchPct: 84 },
    { id: "ns-honey", name: "Honey", category: "Consumer fintech", matchPct: 81 },
    { id: "ns-goat", name: "GOAT", category: "Marketplace", matchPct: 78 },
    { id: "ns-faze", name: "FaZe", category: "Creator media", matchPct: 74 },
    { id: "ns-boingo", name: "Boingo Wireless", category: "Connectivity", matchPct: 71 },
  ],

  // MOCK. Every row is a DEMO SCENARIO, chipped as such on the card: the studio
  // reads no news feed, and none of these events is reported as having
  // happened. What IS real is everything an action points at — the episodes,
  // the topics, the causes, and the fact that the named people are not on this
  // show's board, so a request for them can actually be opened. Relevance
  // scores are ours and illustrative; they are distinct so the ranking is
  // deterministic.
  zeitgeist: [
    {
      id: "z-office",
      kind: "event",
      headline: "Two LA startups announce they are moving headquarters north",
      summary:
        "Both cite engineering hiring, and the argument about whether a company can scale from Los Angeles restarts in public.",
      whyRelevant:
        "Your audience files more where-to-build questions than any other topic, and four of your open requests built here and stayed.",
      relevance: 92,
      timeliness: "Best inside 10 days, while the announcements are the story",
      actions: [
        {
          id: "z-office-nom", kind: "nomination", guestName: "Garry Tan",
          label: "Open a request for Garry Tan",
          detail: "The loudest voice on where founders should live, and he is not on your board.",
        },
        {
          id: "z-office-topic", kind: "topic", topicId: "t1",
          label: "Feature the stayed-in-LA question",
          detail: "Put it on your show page while people are reading about the moves.",
        },
      ],
    },
    {
      id: "z-seed",
      kind: "research",
      headline: "A seed-terms report splits the LA venture crowd",
      summary:
        "A large dataset of first rounds lands, and the funds that quote a national median are being asked to show their own numbers.",
      whyRelevant:
        "The strongest question on your board is about what a seed round in LA actually costs, with 264 upvotes.",
      relevance: 86,
      timeliness: "Three weeks before the arguments settle",
      actions: [
        {
          id: "z-seed-topic", kind: "topic", topicId: "t2",
          label: "Feature the seed-terms question",
          detail: "Already one of your most upvoted questions. This is the week it reads as timely.",
        },
        {
          id: "z-seed-nom", kind: "nomination", guestName: "Sarah Kunst",
          label: "Open a request for Sarah Kunst",
          detail: "Writes first cheques and publishes her reasoning, so she can answer with terms rather than opinion.",
        },
      ],
    },
    {
      id: "z-altman",
      kind: "guest_news",
      headline: "Someone your audience keeps asking for is doing the rounds",
      summary:
        "The person half your listeners plan their roadmap around is everywhere this fortnight, on the back of a release.",
      whyRelevant:
        "Sam Altman carries 4,900 votes platform-wide and has no request open on your board yet.",
      relevance: 84,
      timeliness: "Two weeks of attention, then it moves on",
      actions: [
        {
          id: "z-altman-nom", kind: "nomination", guestName: "Sam Altman",
          label: "Open a request for Sam Altman",
          detail: "Opens at zero votes on your board, and your audience can put its own weight behind it.",
        },
        {
          id: "z-altman-clip", kind: "clip", episodeId: "ep7",
          caption:
            "We argued about building small on purpose two months ago. The same argument is now about model costs. Full episode in the notes.",
          label: "Cut a clip from the Daniel Vassallo episode",
          detail: "You already have tape on the same argument, one guest back.",
        },
      ],
    },
    {
      id: "z-credit",
      kind: "book",
      headline: "A book on why cities lose their companies tops the lists",
      summary:
        "The argument that talent follows capital rather than the other way round is back in the charts, and LA investors are answering it in public.",
      whyRelevant:
        "Both sides of that argument are open requests on your board: Evan Spiegel and Mark Suster.",
      relevance: 80,
      timeliness: "A month, while the book tour runs",
      actions: [
        {
          id: "z-credit-nom", kind: "nomination", guestName: "Andrej Karpathy",
          label: "Open a request for Andrej Karpathy",
          detail: "Built at scale from a Southern California office, so he can answer this from the engineering side.",
        },
        {
          id: "z-credit-topic", kind: "topic", topicId: "t3",
          label: "Feature the exported-credit statement",
          detail: "218 upvotes, and it is the argument the book is having.",
        },
      ],
    },
    {
      id: "z-wildfire",
      kind: "crisis",
      headline: "Wildfire closures shut two LA tech campuses for a fortnight",
      summary:
        "Offices close, events are cancelled, and the organisations that work on recovery are asking for money.",
      whyRelevant:
        "Your listeners work in those buildings, and your causes already fund research and open teaching material.",
      relevance: 78,
      timeliness: "While it is happening",
      actions: [
        {
          id: "z-wildfire-cause", kind: "cause", causeId: "9fe3331a-82fa-4db5-9b2c-1ef0a61724c1",
          label: "Run a questions campaign for Scientific research",
          detail: "Fans put a question and an amount behind it together. Charged only if the episode happens.",
        },
        {
          id: "z-wildfire-clip", kind: "clip", episodeId: "ep3",
          caption:
            "Offices are shut this week. Here is the conversation about what a pause actually costs, from the episode about mine.",
          label: "Cut a clip from the Behind the Pause episode",
          detail: "Tape you already have, on exactly what this week is taking away.",
        },
      ],
    },
    {
      id: "z-remote",
      kind: "debate",
      headline: "The remote-versus-office argument is going round again, and you covered it",
      summary:
        "A short clip from another show restarts the fight about where a small team should sit, and the replies are asking who has actually tried both.",
      whyRelevant:
        "You have an episode on this and a question about why founders still fly north to raise.",
      relevance: 73,
      timeliness: "Days. A viral argument is over inside a week",
      actions: [
        {
          id: "z-remote-clip", kind: "clip", episodeId: "ep4",
          caption:
            "The remote argument keeps coming back. We spent an episode on what shipping fast actually requires, and it lands differently.",
          label: "Cut a clip on shipping fast",
          detail: "Post it into the argument while people are still in the replies.",
        },
        {
          id: "z-remote-topic", kind: "topic", topicId: "t7",
          label: "Feature the Sand Hill Road question",
          detail: "96 upvotes, and it is the question the argument is circling.",
        },
      ],
    },
  ],

  // MOCK answers to the questions a host asks about the studio itself. Kept
  // SEPARATE from moneyFaq, which is the fan-facing document: one is how money
  // moves, the other is how this room works. Both render through the same
  // accordion, so neither is retyped anywhere.
  studioFaq: [
    {
      id: "faq-studio-fee",
      question: "What does dLogos take?",
      answer: [
        "5% of what your fans pledge, listed separately on every receipt, and 5% of sponsorship booked through the studio.",
        "Nothing on a sponsorship you brought in yourself and run off-platform. The terms on each sponsor card show the gross, our share and what you keep.",
      ],
    },
    {
      id: "faq-studio-cost",
      question: "What do the tools cost me?",
      answer: [
        "Transcription is priced by runtime, at $6 an audio hour, and your engagement tier takes a percentage off that rate.",
        "The more your audience shapes the show, the cheaper the tools get. Ask us for your current tier and what the next one takes off.",
      ],
    },
    {
      id: "faq-studio-team",
      question: "Who on my team can see what?",
      answer: [
        "Access is per person, set on their row in the team card. An Owner reaches everything, a Producer runs the show but not the money, an Editor touches what gets published.",
        "Fan emails are the one thing worth deciding deliberately: the export carries names and addresses, and it is off for new teammates by default.",
      ],
    },
    {
      id: "faq-studio-fans",
      question: "Do I own my fan list?",
      answer: [
        "Yes. Every fan who backs a request on your page is yours to export, as a CSV, whenever you want it.",
        "We do not sell it, rent it, or message your fans without you starting the message.",
      ],
    },
    {
      id: "faq-studio-prototype",
      question: "What is real in this prototype?",
      answer: [
        "The podcast, its episodes, its artwork and its links are real. Every guest request, fan, pledge, sponsorship and world event on these screens is invented at demo scale and labeled where it appears.",
        "Nothing you click here is written anywhere, sent to anyone, or charged.",
      ],
    },
  ],

  // MOCK pricing and inventory. Nothing here is a live rate card, which the
  // Amplify tab says on screen. These are dLogos surfaces rather than this
  // show's own, so the reach figures describe the platform, not the audience.
  // The nomination-boost row is the only one whose reach is DERIVED: $1 buys
  // about 100 people, the same rate the boost slider quotes fans and the
  // Pledges tab uses (lib/boost/constants.ts).
  placements: [
    { id: "pl-explore", name: "Explore spotlight", surface: "Top of the dLogos explore page", reach: "About 42,000 visitors a week", priceCents: 60000, unit: "per week", inventory: "2 of 4 slots open in August" },
    { id: "pl-newsletter", name: "Newsletter slot", surface: "The Art of Dialogos, one edition", reach: "18,400 subscribers", priceCents: 45000, unit: "per edition", inventory: "Next open edition: Aug 14" },
    { id: "pl-boost", name: "Nomination boost", surface: "One of your open guest requests, promoted across dLogos", reach: "About 100 people per dollar", priceCents: 10000, unit: "per campaign", inventory: "Available on every open request" },
    { id: "pl-category", name: "Category takeover", surface: "The Technology category page", reach: "About 11,200 category visitors a fortnight", priceCents: 35000, unit: "per fortnight", inventory: "1 of 2 slots open in August" },
  ],

  // MOCK. Real show names, invented moves: labeled illustrative on screen. No
  // claim is made that any of these shows ran any of this.
  peerMoves: [
    { id: "pm-1", show: "This Week in Startups", move: "Opened three guest requests at once instead of one", outcome: "Votes split evenly, and the least obvious name won" },
    { id: "pm-2", show: "LA Venture", move: "Put the top fan question in the episode title", outcome: "Question filing rose for a month afterwards" },
    { id: "pm-3", show: "Acquired", move: "Named a cause before opening pledges rather than after", outcome: "A higher share of voters went on to pledge" },
    { id: "pm-4", show: "The Twenty Minute VC", move: "Ran a 7 day window on a single question", outcome: "Closed with the highest single-question vote count on dLogos" },
  ],

  // MOCK. Demand ACROSS dLogos, not on this show, so these sit above this
  // show's own nomination counts without contradicting them.
  hotGuests: [
    { id: "hg-altman", name: "Sam Altman", votes: 4900, reason: "Requested on 21 shows this quarter. No long-form appearance on an LA show yet." },
    { id: "hg-karpathy", name: "Andrej Karpathy", votes: 3600, reason: "Every AI tooling request eventually asks for him." },
    { id: "hg-collison", name: "Patrick Collison", votes: 2800, reason: "The how-companies-scale argument keeps naming him." },
    { id: "hg-tan", name: "Garry Tan", votes: 2100, reason: "Where-to-build questions are the fastest growing topic on dLogos." },
  ],

  // MOCK captions, REAL episodes (episodeId points at a row in `episodes`).
  clipIdeas: [
    { id: "ci-1", episodeId: "ep7", topic: "Building small on purpose", caption: "We argued about whether staying small is a strategy or an excuse. Two answers, one of them uncomfortable. Full episode in the bio, and the question that split us is open for votes." },
    { id: "ci-2", episodeId: "ep4", topic: "Shipping fast", caption: "Launch fast, lead thoughtfully. Two minutes on why the framework you skipped was never the point." },
    { id: "ci-3", episodeId: "ep8", topic: "Tools for creators", caption: "What content tools actually solve. Posting the part where we disagree, not the part where we agree." },
  ],

  // MOCK. Real show names and hosts; the fit figures and notes are ours, and
  // the tab labels them illustrative. No relationship with any show is implied.
  peerPodcasts: [
    { id: "pp-twist", name: "This Week in Startups", host: "Jason Calacanis", category: "Technology", fansLabel: "Large", overlapPct: 44, note: "Also made in LA, and your audience already listens to both." },
    { id: "pp-laventure", name: "LA Venture", host: "Minnie Ingersoll", category: "Venture", fansLabel: "Small", overlapPct: 37, note: "The closest show to yours on the platform. The easiest first collaboration on this list." },
    { id: "pp-acquired", name: "Acquired", host: "Ben Gilbert and David Rosenthal", category: "Business", fansLabel: "Large", overlapPct: 31, note: "Runs the same argument about how companies get built, at more length." },
    { id: "pp-20vc", name: "The Twenty Minute VC", host: "Harry Stebbings", category: "Venture", fansLabel: "Large", overlapPct: 28, note: "Your open investor requests are names his audience already asks for." },
    { id: "pp-hibt", name: "How I Built This", host: "Guy Raz", category: "Business", fansLabel: "Large", overlapPct: 22, note: "Closest show to the consumer half of your board." },
    { id: "pp-mfm", name: "My First Million", host: "Sam Parr and Shaan Puri", category: "Business", fansLabel: "Medium", overlapPct: 19, note: "Smaller overlap, and the most engaged solo-founder audience on the platform." },
  ],

  // MOCK. Every figure quoted below appears elsewhere in this file: Eva Ho's
  // 145 votes, the $5,000 rung, topic t1's 310 upvotes, the $340 distributed,
  // and Kara Nortman's scheduled status.
  inbound: [
    { id: "in-1", kind: "guest_request", dateLabel: "2h ago", title: "Eva Ho passed 100 votes", detail: "145 people have now asked for her. She is still marked New on your board.", actionLabel: "Open the pipeline", targetTab: "guests" },
    { id: "in-2", kind: "topic", dateLabel: "5h ago", title: "A question passed 300 upvotes", detail: "“What kept Snap in Los Angeles when every investor told you to move north?” is at 310, and it is featured on your page.", actionLabel: "Open the question", targetTab: "topics" },
    { id: "in-3", kind: "milestone", dateLabel: "Yesterday", title: "The show-wide ladder crossed $5,000", detail: "Committed sits at $6,240. The next rung is the on-camera invite at $10,000.", actionLabel: "Open the ladder", targetTab: "pledges" },
    { id: "in-4", kind: "sponsor", dateLabel: "Jul 31", title: "Rivian replied about the hardware requests", detail: "They want to stay on the hardware and mobility campaigns only. Their note is on the sponsor card.", actionLabel: "Open sponsors", targetTab: "sponsors" },
    { id: "in-5", kind: "milestone", dateLabel: "Jul 30", title: "$340 distributed to two causes", detail: "Open source education received $200 and Scientific research $140.", actionLabel: "Open the impact report", targetTab: "pledges" },
    { id: "in-6", kind: "guest_request", dateLabel: "Jul 28", title: "Kara Nortman is scheduled", detail: "Her recording is booked. Four questions are waiting on her nomination.", actionLabel: "Open the pipeline", targetTab: "guests" },
  ],

  // MOCK drafts. Tokens are the same set the outreach templates use, rendered
  // by renderTemplate at preview time so a host sees the real message.
  pushTemplates: [
    { id: "pt-episode", label: "New episode", body: "The new {{podcast}} episode is up. You picked the questions, so tell me which one I should have pushed harder on: {{url}}" },
    { id: "pt-vote", label: "Vote push", body: "{{votes}} of you have asked for {{guest}}. One vote moves it up the board, and it takes a tap: {{url}}" },
    { id: "pt-pledge", label: "Pledge nudge", body: "{{guest}} is the request closest to happening. A pledge is charged only if the episode happens, and it goes to the causes this show funds: {{url}}" },
    { id: "pt-thanks", label: "Thank the backers", body: "Every pledge charged so far has been distributed to the causes this show funds. Thank you. Here is what it did: {{url}}" },
  ],

  // FICTIONAL. Producers, not hosts, are expected to live in this tool, so the
  // studio ships with a real roster rather than a single owner seat.
  team: [
    { id: "tm1", name: "Marta Ferreira", role: "Producer", email: "marta.ferreira@example.com" },
    { id: "tm2", name: "Jonah Pike", role: "Editor", email: "jonah.pike@example.com" },
  ],

  checklist: [
    { id: "c1", label: "Customize your page", detail: "Hero copy, section order and what fans see first.", done: true },
    { id: "c2", label: "Pick your beneficiaries", detail: "Where pledges go when an episode happens.", done: true },
    { id: "c3", label: "Add your dLogos link to your bio & show notes", detail: "The single highest-converting thing you can do.", done: false },
    { id: "c4", label: "Install the vote widget", detail: "Let fans vote from your own site without leaving it.", done: false },
    { id: "c5", label: "Share your impact report with fans", detail: "Show them where the $340 went. The best retention email you'll send.", done: false },
  ],

  // Channel is picked first because it changes the shape of the message, not
  // just its wording: an email can carry the whole case, a DM gets one
  // paragraph, a text gets two sentences.
  outreachTemplates: [
    {
      id: "email-warm", channel: "email", tone: "warm", label: "Warm",
      body: 'Hi {{guest}},\n\nI host {{podcast}}, and something unusual is happening: {{votes}} listeners have publicly asked me to get you on the show. The question they most want answered is "{{topQuestion}}"\n\nIt would be 90 minutes, remote or in person, and you get the raw file. If that sounds worth your time, I will work around your calendar.\n\nEither way, thank you for the work.\n\n{{host}}',
    },
    {
      id: "email-direct", channel: "email", tone: "direct", label: "Direct",
      body: '{{guest}},\n\n{{votes}} of my listeners voted to have you on {{podcast}}. Their top question: "{{topQuestion}}"\n\n90 minutes, remote, you get the raw file and we clear anything you want cleared.\n\nAre you in?\n\n{{host}}',
    },
    {
      id: "dm-direct", channel: "dm", tone: "direct", label: "Direct",
      body: '{{guest}}: {{votes}} listeners of {{podcast}} voted to have you on. Top question they want asked is "{{topQuestion}}"\n\n90 minutes, remote, raw file is yours. Interested?\n\n{{host}}',
    },
    {
      id: "dm-playful", channel: "dm", tone: "playful", label: "Playful",
      body: '{{guest}}, I come bearing receipts: {{votes}} people signed a petition to make me interview you. I did not ask them to.\n\nWhat they want answered: "{{topQuestion}}"\n\nI am easy to say yes to. {{host}}, {{podcast}}.',
    },
    {
      id: "text-direct", channel: "text", tone: "direct", label: "Direct",
      body: '{{guest}}, {{host}} here from {{podcast}}. {{votes}} of my listeners voted to get you on the show. 90 minutes, remote. Worth a conversation?',
    },
    {
      id: "text-warm", channel: "text", tone: "warm", label: "Warm",
      body: '{{guest}}, this is {{host}} from {{podcast}}. {{votes}} listeners asked for you by name. No pressure at all, but I would love to make it happen.',
    },
  ],

  // Each asset ships with two more of the SAME kind, so opening a card is a
  // choice of wording rather than a single take-it-or-leave-it draft. Every
  // figure quoted is one that appears elsewhere in this file: Spiegel's 560
  // votes, Nortman's 270, 2,400 votes cast, 148 backers, 10 requests.
  shareAssets: [
    {
      id: "sa1",
      label: "Bio line",
      body: `Vote on who I interview next → dlogos.xyz/podcasts/${PODCAST_SLUG}`,
      variants: [
        `My listeners pick the next founder → dlogos.xyz/podcasts/${PODCAST_SLUG}`,
        `Who sits in the chair next is up to you → dlogos.xyz/podcasts/${PODCAST_SLUG}`,
      ],
    },
    {
      id: "sa2",
      label: "Show-notes blurb",
      body: `Who should I sit down with next? Listeners are nominating and voting for guests over on dLogos. The most-requested names go to the top of my booking list. Add your vote, or put forward someone nobody has thought of yet: dlogos.xyz/podcasts/${PODCAST_SLUG}`,
      variants: [
        `There is a public page where you decide who I interview next. Nominate a name, back one already on the board, and put the question you want asked next to it: dlogos.xyz/podcasts/${PODCAST_SLUG}`,
        `Every guest on this show is now up for a vote. Listeners nominate, the board ranks by demand, and that ranking is what I book from. 2,400 votes are on it so far: dlogos.xyz/podcasts/${PODCAST_SLUG}`,
      ],
    },
    {
      id: "sa3",
      label: "X post: vote push",
      body: `You keep telling me who to interview. Now there's a scoreboard.\n\nEvan Spiegel is currently top of the list for WeAreLATech. Vote, or nominate someone better:\n\ndlogos.xyz/podcasts/${PODCAST_SLUG}`,
      variants: [
        `I used to pick guests off a list in my head.\n\nNow there is a board, and 560 of you have put Evan Spiegel at the top of it. Vote, or nominate someone better:\n\ndlogos.xyz/podcasts/${PODCAST_SLUG}`,
        `The next founder on this show is being decided in public, right now.\n\n10 requests open. 2,400 votes cast. Add yours:\n\ndlogos.xyz/podcasts/${PODCAST_SLUG}`,
      ],
    },
    {
      id: "sa4",
      label: "X post: thank the fans",
      body: `2,400 votes across 10 guest requests on WeAreLATech. Some of these names I'd never have reached for on my own.\n\nKeep them coming: dlogos.xyz/podcasts/${PODCAST_SLUG}`,
      variants: [
        `2,400 votes. 148 of you have put money behind a conversation that has not happened yet.\n\nI do not take that lightly:\n\ndlogos.xyz/podcasts/${PODCAST_SLUG}`,
        `Ten open requests, and at least three names on that board I would never have reached for.\n\nThat is the point of doing it in public:\n\ndlogos.xyz/podcasts/${PODCAST_SLUG}`,
      ],
    },
    {
      id: "sa5",
      label: "Guest-announcement draft",
      body: `You voted. It worked.\n\nKara Nortman is booked for WeAreLATech. 270 of you asked for this one, and the questions you submitted are going straight into my prep doc.\n\ndlogos.xyz/podcasts/${PODCAST_SLUG}`,
      variants: [
        `You asked 270 times. She said yes.\n\nKara Nortman on WeAreLATech, recording booked. The top question you filed is the one I open with:\n\ndlogos.xyz/podcasts/${PODCAST_SLUG}`,
        `Booked: Kara Nortman.\n\n270 votes put her near the top of the board, and the prep doc is your questions, in your words:\n\ndlogos.xyz/podcasts/${PODCAST_SLUG}`,
      ],
    },
  ],

  widgetSnippet: `<script async src="https://dlogos.xyz/widget.js" data-podcast="${PODCAST_SLUG}"></script>`,

  // MOCK placements on the show's REAL domain (socialLinks' Website entry).
  // The votes are a split of the widget's own 311 and sum to it exactly — an
  // arithmetic test pins that, because a "where it runs" panel that disagrees
  // with the total printed directly above it is worse than no panel.
  widgetDomains: [
    { id: "wd-podcast", host: "wearelatech.com/podcast", votes: 142 },
    { id: "wd-home", host: "wearelatech.com", votes: 96 },
    { id: "wd-guests", host: "wearelatech.com/guests", votes: 44 },
    { id: "wd-blog", host: "blog.wearelatech.com", votes: 29 },
  ],
};
