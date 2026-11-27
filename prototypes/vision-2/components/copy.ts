/**
 * Every visible string on the vision page, in one place so the copy guard
 * (__tests__/copy.test.ts) can read them all. Register: docs/german-copy.md.
 *
 * The arc, per the 2026-09-02 review: hero and field tell a story (episodes,
 * dialogue, never "node" in the visible copy) -> the philosophical backdrop
 * (Towards Discourse Markets) -> the demand that is already out there ->
 * the discourse market as a category -> how it works -> what has happened ->
 * the market -> the wedge -> the ask -> the team -> the demo -> the ripple.
 *
 * Figures come from two places and each group carries its `source`:
 *  - the investor deck (docs/pitch/dlogos_pitch_world_class_v3.html), which is
 *    Ankit's own claim set, August 2026;
 *  - the live prod homepage payload (get_global_metrics via __NEXT_DATA__),
 *    read 2026-09-01 and dated on the page.
 */

export const CONTACT_EMAIL = "ankit@dlogos.xyz";
export const MANIFESTO_URL = "https://ankitb.xyz/blog/towards-discourse-markets";

/** One label per intent, used everywhere that intent appears. */
export const NAV = {
  explore: "Explore nominations",
  contact: "Get in touch",
  start: "Start a nomination",
} as const;

export const HERO = {
  title: "The world decides which episodes happen.",
  lede: "Fans name the guest and the show, in public. Votes, questions and pledges make that demand impossible to ignore.",
  teaserLabel: "Open nomination",
  fieldLabel: "The field behind this page holds one orb per participant. Hover or tap an orb to see who is in it.",
} as const;

export type FieldNodeKey = "speaker" | "show" | "fans" | "beneficiary" | "sponsor";

export interface FieldStep {
  key: string;
  /** Which nodes this step introduces, for the legend chip. */
  nodes: FieldNodeKey[];
  legend: string;
  title: string;
  body: string;
}

/** The scrolled story over the canvas field. Each step lights one more orb. */
export const FIELD_STEPS: FieldStep[] = [
  {
    key: "pair",
    nodes: ["speaker", "show"],
    legend: "Speaker and show",
    title: "One speaker, one show, one dream episode.",
    body: "Every great episode starts as a wish. On dLogos the wish gets a page, a count and a name.",
  },
  {
    key: "fans",
    nodes: ["fans"],
    legend: "Fans",
    title: "Millions already know the next dialogue.",
    body: "They say it under clips and in replies. Here they say it once, in public, with a vote that counts.",
  },
  {
    key: "beneficiary",
    nodes: ["beneficiary"],
    legend: "Beneficiary",
    title: "Every episode can move money to a cause.",
    body: "A pledge names a cause. It is charged only if the episode happens, then released to the beneficiary.",
  },
  {
    key: "sponsor",
    nodes: ["sponsor"],
    legend: "Sponsor",
    title: "Brands back what fans already want.",
    body: "A sponsor underwrites a dialogue with proof of demand, before a minute is recorded. Sponsorships are in progress.",
  },
  {
    key: "field",
    nodes: ["speaker", "show", "fans", "beneficiary", "sponsor"],
    legend: "All five",
    title: "The World's First Discourse Market",
    body: "dLogos is the network that brings these nodes together in dialogue.",
  },
];

/**
 * The one visible use of "node": Ankit's own closing subtext, quoted verbatim.
 * The copy guard bans the word everywhere else in the story.
 */
export const CLOSING_SUBTEXT_ALLOWS_NODES: readonly string[] = [FIELD_STEPS[FIELD_STEPS.length - 1].body];

/** The philosophical backdrop, drawn from Towards Discourse Markets. */
export const BACKDROP = {
  title: "Attention was the market. Discourse is next.",
  eras: [
    { name: "Monologic", years: "1930 to 2000", line: "Radio and television. One voice to many." },
    { name: "Algorithmic", years: "2000 to now", line: "Feeds ranked for attention, paid for by discord." },
    { name: "Dialogic", years: "Now", line: "Participatory, optimized for understanding. Amplified by demand." },
  ],
  body: [
    "Feeds ranked speech by what kept people scrolling. AI is about to multiply that output past anything a person can sort.",
    "Discourse markets align attention, capital and networks toward positive-sum exchange. Podcasting is where dialogue lives. dLogos is where the world asks for it.",
  ],
  link: "Read Towards Discourse Markets",
} as const;

export const DEMAND = {
  title: "The demand is out there, scattered.",
  sub: "People pledge, petition and plead for episodes in public every day. The asks go uncollected.",
  /** Real public posts, embedded live. Ankit supplies more ids. */
  tweets: [{ id: "1670631728422027264", note: "$2.6M in pledges for a debate that never happened" }],
  proof: [
    { amount: "$2.6M", text: "pledged through Chief Nerd for a Peter Hotez vs. RFK Jr. debate. It never aired." },
    { amount: "$300K", text: "on the table for Andrew Wilson vs. Candace Owens." },
    { amount: "$50K", text: "pledged by Harry Stebbings for a conversation with Sadiq Khan." },
  ],
  source: "Public posts, 2023 to 2026, embedded from X",
} as const;

export interface VennCircle {
  key: "pledging" | "petitions" | "crowdfunding" | "podcasting";
  name: string;
  take: string;
  examples: string;
}

export const VENN = {
  title: "A new category where four old ones meet.",
  sub: "Each moves money, signatures or audiences at scale. None starts before the episode exists.",
  center: "dLogos",
  centerLine: "The discourse market",
  circles: [
    { key: "pledging", name: "Pledging", take: "The pledge, charged only on delivery", examples: "GoFundMe, GiveSendGo, every.org" },
    { key: "petitions", name: "Petitions", take: "The public signature with a name on it", examples: "Change.org" },
    { key: "crowdfunding", name: "Crowdfunding", take: "The campaign with a goal and a deadline", examples: "Kickstarter, WeFunder, Colossal" },
    { key: "podcasting", name: "Podcasting", take: "The episode and the audience that wants it", examples: "Spotify, YouTube, Patreon" },
  ] as VennCircle[],
} as const;

export const LADDER = {
  title: "How the market works.",
  sub: "Four ways to act on a nomination. Each is public, each has a price.",
  rungs: [
    { name: "Vote", body: "Free. Public, timestamped, one account once per guest per show.", tag: "Live" },
    { name: "Boost", body: "Pays to put the nomination in front of more fans. dLogos keeps a fee on each boost.", tag: "Live" },
    { name: "Pledge", body: "Saved, not charged. Charged only if the episode happens, released to the named beneficiary, fee listed separately.", tag: "Rolling out" },
    { name: "Sponsor", body: "Underwrites a dialogue with proven demand, before the episode exists.", tag: "In progress" },
  ],
} as const;

export const TRACTION = {
  title: "Two campaigns. 1M+ impressions. $0 spent.",
  stats: [
    { num: "2,045", label: "votes across the two campaigns" },
    { num: "1M+", label: "organic impressions, 250K on one and 750K+ on the other" },
    { num: "15%", label: "of voters shared, the Change.org benchmark" },
    { num: "$75", label: "paid by fans in boosts, the first revenue" },
  ],
  source: "dlogos.xyz campaigns for Lily Tang Williams and Richard Heart, August 2026",
  totals: {
    label: "Live on dlogos.xyz, 1 September 2026",
    items: [
      { num: "3,416", label: "nominations" },
      { num: "8,317", label: "votes" },
      { num: "24,885", label: "speakers" },
      { num: "2.8M", label: "podcasts indexed" },
    ],
  },
} as const;

export const MARKET = {
  title: "A $30B market on its way to $130B.",
  sub: "619M people listen every month and the market grows 27% a year. Nothing in it counts demand before an episode exists.",
  /** Grand View Research: $30B in 2024 to $130B in 2030 at a 27% CAGR. */
  series: [
    { year: 2024, value: 30 },
    { year: 2025, value: 38 },
    { year: 2026, value: 48 },
    { year: 2027, value: 62 },
    { year: 2028, value: 78 },
    { year: 2029, value: 100 },
    { year: 2030, value: 130 },
  ],
  figures: [
    { num: "619M", label: "monthly podcast listeners" },
    { num: "$629M", label: "paid directly to podcasters on Patreon in 2025" },
    { num: "75%+", label: "of listeners say they want to help creators grow" },
    { num: "$0", label: "captured before the episode exists" },
  ],
  source: "Grand View Research, Edison Research, Patreon Creator Census",
} as const;

export const WEDGE = {
  title: "Pre-production demand is the white space.",
  sub: "Spotify, YouTube and Patreon monetize finished episodes. dLogos brokers demand before one exists.",
  moats: [
    { title: "Network economies", body: "Fan demand pulls hosts in. Host participation makes demand actionable. Booked guests bring their audiences back as fans." },
    { title: "A demand graph nobody else has", body: "Every campaign records who wants whom, on which show, and which communities mobilize. Matching improves with every cycle." },
    { title: "Counter-positioning", body: "Brokering pre-production demand would cannibalize the attention business the incumbents already run." },
    { title: "Switching costs", body: "A host's demand history, fan relationships and campaign pipeline live in the Studio. Leaving means abandoning them." },
  ],
  source: "Frameworks: NFX network-effect taxonomy, Hamilton Helmer's 7 Powers",
} as const;

export const FUNDS = {
  title: "$2M to own the demand layer.",
  sub: "SAFE, $25K minimum, 12 months of runway. Growth spend is content: the clips that turn a nomination into a sponsorship.",
  allocation: [
    { pct: 55, label: "Growth and distribution", amount: "$1.1M" },
    { pct: 30, label: "Product and engineering", amount: "$600K" },
    { pct: 15, label: "Ops, legal and finance", amount: "$300K" },
  ],
  milestonesLabel: "12-month milestones",
  milestones: [
    { num: "$50K", label: "sponsorship revenue" },
    { num: "$500K", label: "pledged to campaigns" },
    { num: "50", label: "podcast partners with 50K+ monthly listeners" },
    { num: "100K", label: "weekly active fans" },
  ],
  after: "These milestones position us for a $5M to $6M seed in 2027.",
  beliefsLabel: "What you need to believe",
  beliefs: [
    "Pre-episode demand is valuable and completely overlooked in media.",
    "The demand data we capture compounds into an intelligence engine that gets defensible over time.",
    "Fans who shape shows become their most loyal marketers.",
  ],
  source: "Investor deck, August 2026",
} as const;

export const TEAM = {
  title: "Builders of networks, media and markets.",
  founders: [
    {
      name: "Ankit Bhatia",
      role: "Co-founder, CEO, Product",
      photo: "/pitch/ankit-bhatia.jpg",
      lines: ["2x founder, 2x podcaster, $14M+ raised", "Scaled Sapien to the #1 Ethereum dApp", "Senior Product Director at OKX", "EECS, UC Berkeley"],
    },
    {
      name: "Brian Lowenstein",
      role: "Co-founder, COO, GTM",
      photo: "/pitch/brian-lowenstein.jpg",
      lines: ["5x founder across crowdfunding, media and blockchain", "Founded Third Brain, 30+ dialogues", "MSMS, Kellogg"],
    },
  ],
  crewLabel: "Team",
  crew: [
    ["Arnob", "Founding Engineer"],
    ["Varand", "Engineering"],
    ["TJ", "Partnerships"],
    ["Pruthvi", "GTM"],
    ["Dagim", "Design"],
    ["Rishi", "Content"],
    ["Sufyan", "Sales"],
  ],
  advisorsLabel: "Advisors",
  advisors: [
    ["Andrej Berlin", "Sanctuary"],
    ["Boris G.", "HeyWrite"],
    ["Arpit Gupta", "Hadron"],
    ["Nina Baghdasaryan", "Altitude"],
    ["Frank Donner", "BLKBX"],
  ],
} as const;

/** The demo: scattered asks vortex into one structured page. */
export const CHAOS = {
  title: "Every feed is full of this.",
  sub: "Guests, shows, questions and topics, asked for everywhere and counted nowhere.",
  button: "Make sense of it",
  orderedTitle: "One page. Every ask, counted.",
  orderedSub: "The same asks, on the nomination they belong to. Real rows from dlogos.xyz.",
  replay: "Scatter again",
  columns: { questions: "Questions", topics: "Topics", voices: "What fans said" },
  snapshot: "Snapshot, 31 July 2026",
} as const;

export const RIPPLE = {
  title: "Start a ripple.",
  sub: "Name the episode you want. The rest of the field answers.",
} as const;

export const FOOT = {
  brand: "dLogos",
  site: "dlogos.xyz",
  note: "Numbers on this page are dated where they appear. Sponsorships are in progress.",
} as const;

/** Flattens every string in the copy tables, for the guard test. */
export function allCopyStrings(): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v as Record<string, unknown>).forEach(walk);
  };
  walk({ NAV, HERO, FIELD_STEPS, BACKDROP, DEMAND, VENN, LADDER, TRACTION, MARKET, WEDGE, FUNDS, TEAM, CHAOS, RIPPLE, FOOT });
  return out;
}
