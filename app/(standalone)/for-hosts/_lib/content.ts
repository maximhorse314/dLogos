/**
 * /for-hosts copy: the "For Shows & Hosts" design (Claude Design export
 * "Node Pages dLogos Shows", 2026-10-06), verbatim except where the page now
 * reads live data instead of a sample. Register rules: docs/german-copy.md
 * (pinned by `__tests__/content.test.ts`).
 *
 * Two panels stay illustrations on purpose, and say so on the page: the guest
 * card's "where the votes come from" split (nothing records which audience a
 * vote came from) and the sponsor card (sponsorships are not live).
 */

export interface Fact {
  figure: string;
  label: string;
  source?: { name: string; url: string };
}

export const FACTS: Fact[] = [
  {
    figure: "167M",
    label: "Americans 12+ listened to or watched a podcast last month.",
    source: { name: "Edison Research", url: "https://www.edisonresearch.com/the-infinite-dial-2026/" },
  },
  { figure: "~18K", label: "new podcasts released their first episode in July 2026 alone." },
  { figure: "<1%", label: "of those new shows reached a measurable audience of any real size." },
];

export interface Pillar {
  n: string;
  title: string;
  body: string;
  soon?: boolean;
}

export const PILLARS: Pillar[] = [
  {
    n: "01",
    title: "Reach",
    body: "Every nomination, topic and question on your page comes with share cards and a link. Each fan who posts one puts your show in front of people who do not listen yet, and a guest who wants the seat brings their followers too.",
  },
  {
    n: "02",
    title: "Engagement",
    body: "Listeners get something to do between episodes: vote, ask, rank, share. A show with a live nomination stays in its audience’s week, not just its feed.",
  },
  {
    n: "03",
    title: "New revenue streams",
    soon: true,
    body: "Counted demand is what boosts, pledges and sponsorships run on: fans putting money behind the conversations they want, and brands backing them too. These new revenue streams will be available first to our partner shows.",
  },
];

export interface Stage {
  label: string;
  size: string;
  line: string;
  items: string[];
}

export const STAGES: Stage[] = [
  {
    label: "Early",
    size: "under 10K listeners",
    line: "Your early fans have the energy. Give it a persistent place to land.",
    items: [
      "A page that exists before you ask for it",
      "Guest nominations you can point people to",
      "Share cards for every ask, so early fans do your marketing",
      "Booking leverage beyond your download count",
    ],
  },
  {
    label: "Emerging",
    size: "10K to 100K",
    line: "You compete with shows that have full production teams.",
    items: [
      "Ranked demand so you book the guest fans will share",
      "Guests who campaign for the seat and bring their followers",
      "Questions ranked before you sit down",
      "Engagement counts a sponsor can read",
    ],
  },
  {
    label: "Established",
    size: "100K+ and networks",
    line: "Read demand across channels, and keep every show warm between drops.",
    items: [
      "Nominations as launch campaigns for big episodes",
      "A direct line to what the audience wants next",
      "Featured placement on dLogos, run with the team",
      "More sponsorship surface area: every nomination is inventory beyond the ad read",
      "Pioneer audience-driven podcasting and turn reach into lasting engagement and loyalty",
    ],
  },
];

export interface StartStep {
  num: string;
  title: string;
  body: string;
  cta: string;
  /** Resolved by the page: the search, the Cal link, or a live nomination. */
  action: "find" | "call" | "live";
}

export const START_STEPS: StartStep[] = [
  {
    num: "1",
    title: "Find your page.",
    body: "Search above. Every show in the directory already has one, with a guest leaderboard and ranked questions.",
    cta: "Find your show",
    action: "find",
  },
  {
    num: "2",
    title: "Claim it on a call.",
    body: "Twenty minutes with the team. You say what you want from your audience; we set the page up with you and can feature your nominations.",
    cta: "Book a call",
    action: "call",
  },
  {
    num: "3",
    title: "Activate your network.",
    body: "Nominating and voting is a new habit for your audience, so give them the cue. Post the link consistently and point fans to it: votes, videos and comments collect on your page.",
    cta: "See a live nomination",
    action: "live",
  },
];

export interface Faq {
  q: string;
  a: string;
}

export const FAQ: Faq[] = [
  {
    q: "Is my show already on dLogos?",
    a: "Search for it above. Every show in the directory has a page built from public podcast data, whether or not anyone has claimed it. If yours is missing, book a call and tell us which show it is.",
  },
  {
    q: "What does claiming do?",
    a: "It books a call with the dLogos team so we can learn about you and your show. Once you are approved, you can edit your page to your liking, and we can feature your show’s nominations on dLogos.",
  },
  {
    q: "What does it cost?",
    a: "Nothing for early partners. Your page, the leaderboard, votes and questions are free while we build with our first shows. We plan to introduce pricing down the line, and early partners will keep preferred terms when we do.",
  },
  {
    q: "Do I have to book who fans vote for?",
    a: "No. Votes show demand and create no obligation. You decide who comes on your show. A nomination stays open whether or not you act on it.",
  },
  {
    q: "What do you need from me?",
    a: "Nothing, to start: the page exists and fans can use it without you. Once you claim it, link the page in your bio and in your show notes, so listeners know they can shape your show, and share the nominations you want to see happen.",
  },
];

/** The guest card: an example of a nomination on the host's own page. */
export const GUEST_EXAMPLE = {
  name: "Ana Reyes",
  initials: "AR",
  votes: 1284,
  followers: 745,
  listeners: 539,
};

/** The sponsor mock: the slot a sponsor would take on a nomination. */
export const SPONSOR_EXAMPLE = {
  brands: [
    { name: "Strike", logo: "/logos/sponsors/strike.png" },
    { name: "River", logo: "/logos/sponsors/river.png" },
  ],
  /** The open slot beside them, a dashed plate as on the nomination page: where a host's own sponsor goes. */
  openSlot: "Your brand",
};

/** "Every tile is a show": 12 columns by 10 rows, one of them yours. */
export const WALL_COLUMNS = 12;
export const WALL_SIZE = 120;
export const WALL_YOU_INDEX = 64;
