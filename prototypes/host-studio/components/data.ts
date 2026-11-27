import type { StudioData } from "./types";

/**
 * Seed data for the Host Studio prototype.
 *
 * ── PROVENANCE ───────────────────────────────────────────────────────────
 * REAL (pulled from prod on 2026-08-04 for the v2 studio and reused here
 * verbatim, so the two prototypes describe the same show; baked in, the app
 * never fetches):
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
 *     `activity`, `topics`, `milestones`, `checklist`, `otherPodcasts`,
 *     `sponsors` (bar Rivian's real wordmark) and `sponsorNetwork`.
 *   · Episode `guestName` is read off the real title. None of the ten guests
 *     resolves to a dLogos profile (checked against GET /api/v2/profiles/
 *     search), and prod returns no id or slug for these episodes, so this show
 *     has no dLogos episode PAGE yet: links point at the episode's real audio
 *     URL and at the show's real dLogos page, never a fabricated one.
 *
 * ── ARITHMETIC (machine-verified in __tests__/dataArithmetic.test.ts; no
 *    figure can be falsified by eye — g65) ─────────────────────────────────
 * Tuned to read as a healthy ~4.2k-fan show, and deliberately identical to the
 * v2 studio's figures so the two prototypes cannot contradict each other about
 * the same show. Every delta is positive, and every metric's DAILY rate rises
 * as the window shortens (7d > 30d > 90d), so "up and to the right" survives
 * someone dividing by the window.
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
 *     pledges.committedCents.
 *   · stats["90d"].pledgedCents === pledges.committedCents.
 *   · Σ fan `votes` (2,400) === Σ guest lifetime votes.
 *   · `totalFans` 4,200 and the request count both appear in
 *     `podcast.tagline`, pinned by the same suite, and the Fans tab derives
 *     its "+N more fans" aggregate line from totalFans rather than restating
 *     a number.
 *   · committed $6,240 sits a quarter of the way from the $5,000 rung to
 *     $10,000, so the ladder demos mid-climb.
 *   · $340 released splits evenly across the two selected causes ($170 each)
 *     with no remainder, so the impact report's cards sum to the headline.
 *     The same $340 is the figure the setup checklist tells the host to share.
 *   · The three impact figures on the Pledges tab reconcile: $6,240 pledged
 *     plus $1,180 charged is the $7,420 the report says fans have put behind
 *     conversations.
 */

const PODCAST_SLUG =
  "wearelatech-los-angeles-startups-podcast-hosted-by-espree-devora-af961d1d";
const PODCAST_URL = `https://dlogos.xyz/podcasts/${PODCAST_SLUG}`;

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
    },
    "30d": {
      votes: 520, votesDelta: 140,
      newFans: 168, newFansDelta: 24,
      pageViews: 8900, pageViewsDelta: 1150,
      pledgedCents: 226000, pledgedCentsDelta: 41000,
    },
    "90d": {
      votes: 1430, votesDelta: 460,
      newFans: 410, newFansDelta: 128,
      pageViews: 24600, pageViewsDelta: 6400,
      pledgedCents: 624000, pledgedCentsDelta: 198000,
    },
  },

  activity: [
    { id: "a1", dateLabel: "2h ago", kind: "vote", text: "Renata C. voted for Evan Spiegel" },
    { id: "a2", dateLabel: "5h ago", kind: "pledge", text: "Omar S. pledged $150 toward Kara Nortman" },
    { id: "a3", dateLabel: "9h ago", kind: "topic", text: "Tobias V. asked “What does a seed round in LA actually cost you in equity?”" },
    { id: "a4", dateLabel: "Yesterday", kind: "share", text: "Halima O. shared the Palmer Luckey request on X" },
    { id: "a5", dateLabel: "Yesterday", kind: "vote", text: "Nina A. voted for Mark Suster" },
    { id: "a6", dateLabel: "Jul 28", kind: "follow", text: "Sunny B. started following the show" },
    { id: "a7", dateLabel: "Jul 28", kind: "vote", text: "Grant M. voted for Palmer Luckey" },
    { id: "a8", dateLabel: "Jul 27", kind: "topic", text: "Kofi M. asked “Why do LA founders still fly to Sand Hill Road to raise?”" },
    { id: "a9", dateLabel: "Jul 26", kind: "pledge", text: "Nina A. pledged $200 toward Evan Spiegel" },
    { id: "a10", dateLabel: "Jul 25", kind: "share", text: "Wes T. shared the show page in a founders newsletter" },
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
      votesThisWeek: 34,
      votesTrend: [22, 23, 25, 26, 27, 29, 32, 34],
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
      votesThisWeek: 26,
      votesTrend: [16, 17, 18, 19, 20, 22, 24, 26],
      status: "new",
      topQuestions: [
        "What does a seed round in LA actually cost you in equity?",
        "Which LA companies did Upfront pass on, and what did the pass get wrong?",
        "How much of a term sheet is priced on the founder being in the room?",
      ],
      topVoters: ["Tobias Vance", "Nina Alvarez", "Grant Mireles"],
      dossier: null,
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
      votesThisWeek: 20,
      votesTrend: [12, 13, 14, 15, 16, 17, 19, 20],
      status: "new",
      topQuestions: [
        "Should a hardware founder build in LA or go where the supply chain is?",
        "What does a defence company owe the city it is built in?",
      ],
      topVoters: ["Halima Okafor", "Grant Mireles", "Wes Tanaka"],
      dossier: null,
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
      votesThisWeek: 17,
      votesTrend: [10, 11, 11, 12, 13, 14, 16, 17],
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
      votesThisWeek: 13,
      votesTrend: [7, 8, 8, 9, 10, 11, 12, 13],
      status: "contacted",
      topQuestions: [
        "What did moving the fund to LA change about the deals you see?",
        "Where is community-led investing weakest?",
      ],
      topVoters: ["Grant Mireles", "Sunny Bhatt", "Nina Alvarez"],
      dossier: null,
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
      votesThisWeek: 11,
      votesTrend: [6, 6, 7, 8, 8, 9, 10, 11],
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
      votesThisWeek: 9,
      votesTrend: [4, 5, 6, 6, 7, 7, 8, 9],
      status: "new",
      topQuestions: [
        "Why do LA founders still fly to Sand Hill Road to raise?",
        "What signal do LA seed funds systematically miss?",
      ],
      topVoters: ["Kofi Mensah", "Sunny Bhatt", "June Park"],
      dossier: null,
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
      votesThisWeek: 7,
      votesTrend: [3, 4, 4, 5, 5, 6, 6, 7],
      status: "contacted",
      topQuestions: [
        "Which Idealab company should have worked and did not?",
        "How do you kill an idea early without killing the team?",
      ],
      topVoters: ["Elena Marsh", "Wes Tanaka", "Tobias Vance"],
      dossier: null,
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
      votesThisWeek: 6,
      votesTrend: [2, 3, 3, 4, 4, 4, 5, 6],
      status: "new",
      topQuestions: [
        "What does a female-founder thesis look like once it is priced rather than promised?",
        "Which part of the LA consumer market is still underfunded?",
      ],
      topVoters: ["Kofi Mensah", "June Park", "Renata Cho"],
      dossier: null,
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
      votesThisWeek: 5,
      votesTrend: [1, 2, 2, 3, 3, 4, 4, 5],
      status: "new",
      topQuestions: [
        "What did EarthLink get right about being early that people now forget?",
        "What would you tell a founder building infrastructure nobody is asking for yet?",
      ],
      topVoters: ["Wes Tanaka", "Halima Okafor", "June Park"],
      dossier: null,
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
      firstSeen: "Jan 2026",
      timeline: [
        { dateLabel: "Yesterday", text: "Voted for Mark Suster" },
        { dateLabel: "Jul 26", text: "Pledged $200 toward Evan Spiegel" },
        { dateLabel: "Jul 22", text: "Asked “What would make you move a company out of LA?”" },
        { dateLabel: "Jul 14", text: "Referred 6 new fans via her share link" },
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
      firstSeen: "Dec 2025",
      timeline: [
        { dateLabel: "5h ago", text: "Pledged $150 toward Kara Nortman" },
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
      firstSeen: "Dec 2025",
      timeline: [
        { dateLabel: "9h ago", text: "Asked “What does a seed round in LA actually cost you in equity?”" },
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
      firstSeen: "Mar 2026",
      timeline: [
        { dateLabel: "Yesterday", text: "Shared the Palmer Luckey request on X" },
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
      firstSeen: "Dec 2025",
      timeline: [],
      isAnonymous: true,
    },
  ],

  // Real dLogos causes (ids + names from GET /api/v2/pledge-causes).
  // The one-clause missions are ours — the API returns description: null.
  // The two this show funds lead the list: open source education and
  // scientific research are what a room full of self-taught founders backs.
  causes: [
    { id: "55e1eb92-b8ed-40c7-b745-9c19f221b4db", name: "Open source education", mission: "free, openly licensed course material for anyone" },
    { id: "9fe3331a-82fa-4db5-9b2c-1ef0a61724c1", name: "Scientific research", mission: "early-stage research that struggles to get funded" },
    { id: "cde11551-a53c-4d96-b594-562a4e297734", name: "AI safety research", mission: "independent work on making advanced AI systems controllable" },
    { id: "39a22b04-b6db-433a-b51a-ac1d4189debe", name: "Mental health access", mission: "therapy and crisis support for people who can't afford it" },
    { id: "27a066d4-f097-4d41-92f7-c040d34606c5", name: "Free speech advocacy", mission: "legal defence for journalists and open inquiry" },
    { id: "099fa9c9-ca56-4892-8d7f-1f00b84a8cf1", name: "Climate & clean energy", mission: "deployment of clean firm power and grid capacity" },
  ],
  selectedCauseIds: [
    "55e1eb92-b8ed-40c7-b745-9c19f221b4db",
    "9fe3331a-82fa-4db5-9b2c-1ef0a61724c1",
  ],

  // Host-authored rewards — the meeting-note decision that milestone rewards
  // are bespoke, not a platform-defined ladder. Scaled to this show: $6,240
  // pledged sits between the second and third rung, so the ladder demos
  // mid-climb rather than finished or barely started.
  milestones: [
    { id: "m1", thresholdCents: 250000, reward: "I'll give the campaign a shout-out in the next episode's intro" },
    { id: "m2", thresholdCents: 500000, reward: "I'll record a video reply to the top 5 fan questions" },
    { id: "m3", thresholdCents: 1000000, reward: "I'll personally invite the top-voted guest on camera" },
  ],

  pledges: {
    committedCents: 624000,
    chargedCents: 118000,
    releasedCents: 34000,
    backers: 148,
  },

  topics: [
    { id: "t1", type: "question", text: "What kept Snap in Los Angeles when every investor told you to move north?", guestName: "Evan Spiegel", upvotes: 310, comments: 28, voters: ["Renata Cho", "Nina Alvarez", "Tobias Vance", "Omar Silva"], state: "featured" },
    { id: "t2", type: "question", text: "What does a seed round in LA actually cost you in equity?", guestName: "Mark Suster", upvotes: 264, comments: 22, voters: ["Tobias Vance", "Nina Alvarez", "Grant Mireles"], state: "normal" },
    { id: "t3", type: "statement", text: "Los Angeles keeps building the companies and exporting the credit for them.", guestName: null, upvotes: 218, comments: 19, voters: ["Omar Silva", "Halima Okafor", "Grant Mireles"], state: "normal" },
    { id: "t4", type: "question", text: "What does it take to fund a category nobody has a comparable for?", guestName: "Kara Nortman", upvotes: 186, comments: 15, voters: ["Renata Cho", "Omar Silva", "Elena Marsh"], state: "normal" },
    { id: "t5", type: "question", text: "Should a hardware founder build in LA or go where the supply chain is?", guestName: "Palmer Luckey", upvotes: 152, comments: 14, voters: ["Halima Okafor", "Grant Mireles", "Wes Tanaka"], state: "answered" },
    { id: "t6", type: "statement", text: "A consumer exit in LA gets filed as luck. The same exit in the Bay gets filed as a playbook.", guestName: "Michael Dubin", upvotes: 121, comments: 11, voters: ["Omar Silva", "Kofi Mensah"], state: "answered" },
    { id: "t7", type: "question", text: "Why do LA founders still fly to Sand Hill Road to raise?", guestName: "Eva Ho", upvotes: 96, comments: 9, voters: ["Kofi Mensah", "Sunny Bhatt", "June Park"], state: "normal" },
    { id: "t8", type: "question", text: "What did moving the fund to LA change about the deals you see?", guestName: "Alexis Ohanian", upvotes: 71, comments: 7, voters: ["Grant Mireles", "Sunny Bhatt", "Nina Alvarez"], state: "normal" },
    { id: "t9", type: "statement", text: "The unedited founder episodes are the ones people finish.", guestName: null, upvotes: 42, comments: 6, voters: ["Nina Alvarez", "Elena Marsh", "June Park"], state: "normal" },
    { id: "t10", type: "question", text: "Can we get a full episode on what you'd tell yourself before the first pitch?", guestName: null, upvotes: 18, comments: 3, voters: ["June Park"], state: "hidden" },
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

  // REAL episodes — the 10 most recent from this show's live feed via prod's
  // GET /api/v2/podcasts/<id>/episodes-rss (2026-08-04). Titles, dates,
  // durations, per-episode artwork and audio URLs are all real; guest names
  // are read off the real titles. EVERY status below is FICTIONAL and
  // host-private: transcribed / featured / hidden / pinned, and the takeaway
  // and chapter counts. Note prod returns no id or slug for these, so this
  // show has no dLogos episode PAGE yet — links point at the episode's real
  // audio URL and at the show's real dLogos page, never a fabricated one.
  episodes: [
    {
      id: "ep1",
      title: "Elevating Self Worth and Choosing Yourself with Lihi Be",
      dateLabel: "Jul 29, 2026",
      duration: "1h 08m",
      guestName: "Lihi Benisty",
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
  // domain, see the provenance block. The other two rows are DEMO: those brands
  // are real LA and LA-adjacent tech companies, the sponsorship relationships
  // are not, so they carry the "demo" chip and monogram tiles rather than
  // borrowed logos. Every `since` date is illustrative.
  sponsors: [
    {
      id: "sp-rivian",
      name: "Rivian",
      category: "EV / Automotive",
      since: "2024",
      logoSrc: "/prototypes/host-studio/rivian-wordmark.svg",
      isReal: true,
    },
    { id: "sp-servicetitan", name: "ServiceTitan", category: "Vertical software", since: "2025", logoSrc: null, isReal: false },
    { id: "sp-whatnot", name: "Whatnot", category: "Live commerce", since: "2026", logoSrc: null, isReal: false },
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

  outreachTemplates: [
    {
      tone: "warm",
      label: "Warm",
      body:
        'Hi {{guest}}. I host {{podcast}}, and something unusual is happening: {{votes}} listeners have publicly asked me to get you on the show. The question they most want answered: "{{topQuestion}}". I\'d love to make it happen. Any interest?\n\n{{host}}',
    },
    {
      tone: "direct",
      label: "Direct",
      body:
        '{{guest}}, {{votes}} of my listeners have voted to have you on {{podcast}}. Their top question: "{{topQuestion}}".\n\n90 minutes, remote, you get the raw file. Are you in?\n\n{{host}}',
    },
    {
      tone: "playful",
      label: "Playful",
      body:
        "{{guest}}, I come bearing receipts: {{votes}} people signed a petition to make me interview you. I didn't ask them to. They just did it.\n\nThe thing they're most desperate to hear you answer: \"{{topQuestion}}\"\n\nI'm easy to say yes to. {{podcast}}, whenever suits.\n\n{{host}}",
    },
  ],

  // Every figure quoted is one that appears elsewhere in this file: Spiegel's
  // 560 votes, Nortman's 270, 2,400 votes cast across 10 requests.
  shareAssets: [
    {
      id: "sa1",
      label: "Bio line",
      body: `Vote on who I interview next → dlogos.xyz/podcasts/${PODCAST_SLUG}`,
    },
    {
      id: "sa2",
      label: "Show-notes blurb",
      body: `Who should I sit down with next? Listeners are nominating and voting for guests over on dLogos. The most-requested names go to the top of my booking list. Add your vote, or put forward someone nobody has thought of yet: dlogos.xyz/podcasts/${PODCAST_SLUG}`,
    },
    {
      id: "sa3",
      label: "X post: vote push",
      body: `You keep telling me who to interview. Now there's a scoreboard.\n\nEvan Spiegel is currently top of the list for WeAreLATech. Vote, or nominate someone better:\n\ndlogos.xyz/podcasts/${PODCAST_SLUG}`,
    },
    {
      id: "sa4",
      label: "X post: thank the fans",
      body: `2,400 votes across 10 guest requests on WeAreLATech. Some of these names I'd never have reached for on my own.\n\nKeep them coming: dlogos.xyz/podcasts/${PODCAST_SLUG}`,
    },
    {
      id: "sa5",
      label: "Guest-announcement draft",
      body: `You voted. It worked.\n\nKara Nortman is booked for WeAreLATech. 270 of you asked for this one, and the questions you submitted are going straight into my prep doc.\n\ndlogos.xyz/podcasts/${PODCAST_SLUG}`,
    },
  ],

  widgetSnippet: `<script async src="https://dlogos.xyz/widget.js" data-podcast="${PODCAST_SLUG}"></script>`,
};
