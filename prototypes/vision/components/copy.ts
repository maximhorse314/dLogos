/**
 * Every visible string on the vision page, in one place so the copy guard
 * (__tests__/copy.test.ts) can read them all. Register: docs/german-copy.md.
 *
 * Figures come from two places and each group carries its `source`:
 *  - the investor deck (docs/pitch/dlogos_pitch_world_class_v3.html), which is
 *    Ankit's own claim set, August 2026;
 *  - the live prod homepage payload (get_global_metrics via __NEXT_DATA__),
 *    read 2026-09-01 and dated on the page.
 */

export const CONTACT_EMAIL = "ankit@dlogos.xyz";

/** One label per intent, used everywhere that intent appears. */
export const NAV = {
  explore: "Explore nominations",
  contact: "Get in touch",
} as const;

export const HERO = {
  title: "The world decides which conversations happen.",
  lede:
    "Fans name a guest for a show and vote in public. Questions, boosts and pledges make that demand impossible to ignore.",
  fieldLabel:
    "The field behind this page holds one orb per participant. Hover or tap an orb to see who is in it.",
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

/**
 * The scrolled story over the canvas field. Each step lights one more node;
 * the copy states what that node gives and gets, as mechanism, not mood.
 */
export const FIELD_STEPS: FieldStep[] = [
  {
    key: "pair",
    nodes: ["speaker", "show"],
    legend: "Speaker and show",
    title: "A conversation is two nodes.",
    body:
      "A speaker with something to say, and a show whose audience wants to hear it. dLogos pairs them on one public page, with one vote count and one open question.",
  },
  {
    key: "fans",
    nodes: ["fans"],
    legend: "Fans",
    title: "Fans are the third node.",
    body:
      "Attention is not passive. Fans vote, file questions, share and correct, and the pairing bends toward what comes back.",
  },
  {
    key: "beneficiary",
    nodes: ["beneficiary"],
    legend: "Beneficiary",
    title: "The beneficiary sits outside the studio.",
    body:
      "A pledge names who the conversation is for: a cause or a community. The card is saved, charged only if the episode happens, and the money is released to them.",
  },
  {
    key: "sponsor",
    nodes: ["sponsor"],
    legend: "Sponsor",
    title: "Capital enters the orbit.",
    body:
      "A sponsor underwrites a conversation fans have already asked for, before it exists. Demand first, money second: the order that keeps the room honest. Sponsorships are in progress.",
  },
  {
    key: "field",
    nodes: ["speaker", "show", "fans", "beneficiary", "sponsor"],
    legend: "Five nodes",
    title: "The World's First Discourse Market",
    body: "dLogos is the network that brings these nodes together in dialogue.",
  },
];

export const LADDER = {
  title: "Every fan action is a term a host can check.",
  sub: "Four ways to act on a nomination. Each is public, and each has its own price.",
  rungs: [
    {
      name: "Vote",
      body: "Free. Public, timestamped, one account once per guest per show.",
      tag: "Live",
    },
    {
      name: "Boost",
      body: "Pays to put the nomination in front of more fans. dLogos keeps a fee on each boost.",
      tag: "Live",
    },
    {
      name: "Pledge",
      body:
        "Saved, not charged. Charged only if the episode happens, released to the named beneficiary, fee listed separately.",
      tag: "Rolling out",
    },
    {
      name: "Sponsor",
      body: "Underwrites a conversation with proven demand, before the episode exists.",
      tag: "In progress",
    },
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
  title: "619M monthly listeners. $0 captured before the episode exists.",
  sub: "Every tool in podcasting monetizes a finished episode. Nothing counts the demand that comes first.",
  figures: [
    { num: "$30B", label: "podcast market in 2024, $130B by 2030 at 27% a year" },
    { num: "$629M", label: "paid directly to podcasters on Patreon in 2025" },
    { num: "75%+", label: "of listeners say they want to help creators grow" },
  ],
  source: "Grand View Research, Edison Research, Patreon Creator Census",
  proofTitle: "Fans already pay for the conversations they want.",
  proof: [
    { amount: "$2.6M", text: "raised by Chief Nerd for a Peter Hotez vs. RFK Jr. charity debate" },
    { amount: "$300K", text: "on the table for Andrew Wilson vs. Candace Owens" },
    { amount: "$50K", text: "pledged by Harry Stebbings for a conversation with Sadiq Khan" },
  ],
  proofSource: "Public offers, 2025 to 2026",
} as const;

export const WEDGE = {
  title: "Pre-production distribution is the white space.",
  sub: "Spotify, YouTube and Patreon monetize finished episodes. dLogos brokers the demand before one exists, then expands downstream.",
  moats: [
    {
      title: "Network economies",
      body: "Fan demand pulls hosts in. Host participation makes demand actionable. Booked guests bring their audiences back as fans.",
    },
    {
      title: "A demand graph nobody else has",
      body: "Every campaign records who wants whom, on which show, and which communities mobilize. Matching improves with every cycle.",
    },
    {
      title: "Counter-positioning",
      body: "Brokering pre-production demand would cannibalize the attention business the incumbents already run.",
    },
    {
      title: "Switching costs",
      body: "A host's demand history, fan relationships and campaign pipeline live in the Studio. Leaving means abandoning them.",
    },
  ],
  source: "Frameworks: NFX network-effect taxonomy, Hamilton Helmer's 7 Powers",
} as const;

export const TEAM = {
  title: "Built by people who have built networks, media and markets.",
  founders: [
    {
      name: "Ankit Bhatia",
      role: "Co-founder, CEO, Product",
      photo: "/pitch/ankit-bhatia.jpg",
      lines: [
        "2x founder, 2x podcaster, $14M+ raised",
        "Scaled Sapien to the #1 Ethereum dApp",
        "Senior Product Director at OKX",
        "EECS, UC Berkeley",
      ],
    },
    {
      name: "Brian Lowenstein",
      role: "Co-founder, COO, GTM",
      photo: "/pitch/brian-lowenstein.jpg",
      lines: [
        "5x founder across crowdfunding, media and blockchain",
        "Founded Third Brain, 30+ dialogues",
        "MSMS, Kellogg",
      ],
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

export const CLOSING = {
  title: "The best conversations haven't happened yet.",
  sub: "Raising a $2M pre-seed on a SAFE to own the demand layer before anyone else does.",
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
  walk({ NAV, HERO, FIELD_STEPS, LADDER, TRACTION, MARKET, WEDGE, TEAM, CLOSING, FOOT });
  return out;
}
