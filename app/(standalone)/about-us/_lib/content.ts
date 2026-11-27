/**
 * Every visible string on /about-us, in one place so the copy guard
 * (`__tests__/content.test.ts`) reads them all. Register: docs/german-copy.md
 * (no em dashes, no exclamation marks, no hype adjectives, no filler adverbs).
 *
 * Each section opens with its letter and states its point in its h2, with no
 * question line over the heading. The eight lettered sections are the eight
 * letters of διάλογος, so the spine down the left edge spells the word as the
 * reader scrolls. Two sections carry
 * no letter: the case files (after the lineage) and the discourse market
 * (after the charter).
 *
 * Founder lines start from the ones published on /vision (`prototypes/vision-2/
 * components/copy.ts` TEAM), Ankit's own claim set, trimmed by Ankit for this
 * page (no OKX line, roles without the function); Brian's degree line adds the
 * deck's "BS, Northwestern" (docs/pitch, v11 team slide).
 */

import type { FieldNodeKey } from "../../links/_components/field/nodeColors";

export type SectionId = "top" | "name" | "lineage" | "gap" | "how" | "now" | "team" | "values";

export interface SpineEntry {
  id: SectionId;
  /** One letter of διάλογος, in order. */
  letter: string;
  label: string;
}

/** The page's spine: δ ι ά λ ο γ ο ς, one letter per section, in page order. */
export const SPINE: readonly SpineEntry[] = [
  { id: "top", letter: "δ", label: "dLogos" },
  { id: "name", letter: "ι", label: "The name" },
  { id: "lineage", letter: "ά", label: "The lineage" },
  { id: "gap", letter: "λ", label: "Who decides" },
  { id: "how", letter: "ο", label: "How it works" },
  { id: "now", letter: "γ", label: "Happening now" },
  { id: "team", letter: "ο", label: "Who we are" },
  { id: "values", letter: "ς", label: "What we stand for" },
];

export const WORD = "διάλογος";

export function spineEntry(id: SectionId): SpineEntry {
  const entry = SPINE.find((s) => s.id === id);
  if (!entry) throw new Error(`about: no spine entry for ${id}`);
  return entry;
}

/** The header, in the same shape as /for-hosts and /for-guests. */
export const NAV = {
  vision: "The vision",
  shows: "For shows",
  guests: "For guests",
  explore: "Explore nominations",
  call: "Book a call",
} as const;

export const HERO = {
  eyebrow: "About dLogos",
  /** The canvas gathers the name and holds it. One word, so there is nothing to tap through. */
  words: ["dLogos"] as const,
  title: "Dialogue, decided by everyone.",
  lede: "Fans name the guest and the show they want to hear, in public. Every vote carries a name, so a host can see exactly who is asking.",
  primary: "Start a nomination",
  secondary: "See what is live",
} as const;

/** The house platform icons (components/ui/atoms/icons) an ask can carry. */
export type AskPlatform = "x" | "youtube" | "reddit" | "spotify" | "discord" | "applePodcasts" | "threads";

export interface Ask {
  platform: AskPlatform;
  /** Where it was posted: the platform, then the kind of post or the community. */
  where: string;
  text: string;
}

const ASK_ROWS: readonly (readonly Ask[])[] = [
  [
    { platform: "x", where: "X · reply", text: "someone get Vitalik on Lex already" },
    { platform: "youtube", where: "YouTube · comment", text: "Huberman and Naval on attention. I would pay for this." },
    { platform: "reddit", where: "Reddit · r/JoeRogan", text: "Why does nobody ask Saylor the hard questions?" },
    { platform: "x", where: "X · quote post", text: "Kathryn Haun on No Priors. Who audits the models?" },
    { platform: "spotify", where: "Spotify · comment", text: "Magnus Carlsen on Armchair Expert, please" },
    { platform: "discord", where: "Discord · #guest-ideas", text: "Get two people who disagree on AI risk in one room" },
    { platform: "threads", where: "Threads · reply", text: "Marc Andreessen vs. a teacher on AI in schools" },
  ],
  [
    { platform: "x", where: "X · reply", text: "Rogan needs a real economist on. Not a pundit." },
    { platform: "youtube", where: "YouTube · comment", text: "Has anyone asked Jensen what he'd do differently?" },
    { platform: "reddit", where: "Reddit · r/lexfridman", text: "Lex should talk to a farmer. A real one." },
    { platform: "x", where: "X · reply", text: "Diary of a CEO, do one on loneliness in men" },
    { platform: "applePodcasts", where: "Apple Podcasts · review", text: "5 stars but PLEASE have Brené Brown back" },
    { platform: "discord", where: "Discord · #suggestions", text: "Simone Biles on Modern Wisdom would be unreal" },
    { platform: "reddit", where: "Reddit · r/podcasts", text: "I want a 3-hour debate where nobody gets cut off" },
  ],
];

/**
 * The two rows that drift under the hero: the kind of request fans post every
 * day in reply threads, comment boxes and reviews. Written examples of the
 * genre (the region's label says so), not quotes of real posts.
 */
export const ASKS = {
  label: "Examples of requests for conversations, posted across the internet",
  counted: "+1 counted",
  caption: { lead: "Every one of these is a vote nobody counted.", accent: "We count them." },
  rows: ASK_ROWS,
} as const;

/**
 * The name story: one word that turns through three states as the stage scrolls
 * (dia·logos, dLogos, decentralizing the Logos), a line of meaning under each.
 */
export const NAME = {
  title: "Dialogue, with a d for decentralizing.",
  /** The small words under the big one: dia is "through", the gold d is "decentralizing", logos is "the word". */
  glosses: { dia: "through", d: "decentralizing", logos: "the word" },
  beats: [
    {
      key: "dia",
      label: "dia·logos",
      body: "Dia is through, across, between. Logos is the word: the account a society gives of itself.",
    },
    {
      key: "dlogos",
      label: "dLogos",
      body: "A dialogue is meaning that moves between people, not down from a podium. The d is for decentralizing.",
    },
    {
      key: "decentralizing",
      label: "decentralizing the Logos",
      body: "The Logos leaves any one set of hands and goes to everyone who wants to hear it.",
    },
  ],
} as const;

export interface EraImage {
  src: string;
  alt: string;
  credit: string;
  /** The source page, for a licensed photo whose license asks for attribution. */
  creditHref?: string;
  width: number;
  height: number;
  /** `object-position` when the art box crops the picture (a tall photo in a wide box). */
  position?: string;
}

export interface Era {
  key: string;
  when: string;
  name: string;
  line: string;
  /** A committed image in public/images/about/ (none for the drawn room). */
  image: EraImage | null;
  /** The podcast era: the picture carries a "Rec" light and a running clock. */
  recording?: boolean;
  live?: boolean;
}

/** The podcast card's clock starts three hours in: 3:04:17. */
export const RECORDING = { label: "Rec", startSeconds: 3 * 3600 + 4 * 60 + 17 } as const;

const ERAS: Era[] = [
  {
    key: "agora",
    when: "5th c. BCE",
    name: "The agora",
    line: "Citizens argued in the open, in person, for anyone who showed up.",
    image: {
      src: "/images/about/agora.webp",
      alt: "The School of Athens, Raphael's fresco of philosophers in conversation",
      credit: "Raphael, The School of Athens, 1509 to 1511",
      width: 640,
      height: 496,
    },
  },
  {
    key: "press",
    when: "1440",
    name: "The printing press",
    line: "An argument could outlive the room it started in.",
    image: {
      src: "/images/about/printing-press.webp",
      alt: "A woodcut of printers working a hand press",
      credit: "Jost Amman, woodcut, 1568",
      width: 520,
      height: 670,
    },
  },
  {
    key: "coffee",
    when: "17th c.",
    name: "The coffee house",
    line: "Strangers debated across class for the price of a cup. London called them penny universities.",
    image: {
      src: "/images/about/coffee-house.webp",
      alt: "A painting of a crowded London coffee house",
      credit: "A London coffee house, about 1700",
      width: 640,
      height: 409,
    },
  },
  {
    key: "podcast",
    when: "2000s",
    name: "The long-form podcast",
    line: "Three hours, no editor, no time limit. One person still decides who sits down.",
    image: {
      src: "/images/about/microphone.webp",
      alt: "A studio microphone hanging in its shock mount",
      credit: "Photo: Michael Rhys, CC BY 2.0",
      creditHref: "https://commons.wikimedia.org/wiki/File:Neumann_U87_microphone_20050905.jpg",
      width: 640,
      height: 960,
      position: "50% 78%",
    },
    recording: true,
  },
  {
    key: "now",
    when: "Now",
    name: "Dialogue activism",
    line: "The audience calls the conversation before it airs. The room decides who is in it.",
    image: null,
    live: true,
  },
];

export const LINEAGE = {
  title: "Every era built a room for dialogue. This is the next one.",
  eras: ERAS,
  coda: "Every earlier leap changed the medium. This one changes who calls the conversation.",
} as const;

/** A portrait in public/images/about/cases/, 4:5, with its Wikimedia Commons source and license. */
export interface CasePhoto {
  src: string;
  width: number;
  height: number;
  author: string;
  license: string;
  href: string;
}

export interface CasePerson {
  name: string;
  role: string;
  photo: CasePhoto;
}

export interface CaseFile {
  key: string;
  /** The exhibit letter on the tab. */
  letter: string;
  tab: string;
  when: string;
  title: string;
  /** The nomination on dlogos.xyz, where a visitor can add a vote. Exhibit A has none. */
  nomination?: string;
  left: CasePerson;
  right: CasePerson;
  beats: readonly [string, string, string];
  /** Exhibit A only: what strangers pledged in posts for a conversation that never aired. */
  pledged?: { amount: string; label: string };
}

const commons = (file: string) => `https://commons.wikimedia.org/wiki/File:${file}`;

const CASE_FILES: readonly CaseFile[] = [
  {
    key: "hotez",
    letter: "A",
    tab: "Hotez × RFK Jr.",
    when: "Exhibit A · June 2023",
    title: "The multimillion-dollar conversation that never happened",
    left: {
      name: "Peter Hotez",
      role: "Vaccine scientist",
      photo: {
        src: "/images/about/cases/hotez.webp",
        width: 600,
        height: 750,
        author: "Larry D. Moore",
        license: "CC BY 4.0",
        href: commons("Peter_Hotez_2019_Texas_Book_Festival.jpg"),
      },
    },
    right: {
      name: "Robert F. Kennedy Jr.",
      role: "Then a presidential candidate",
      photo: {
        src: "/images/about/cases/rfk.webp",
        width: 600,
        height: 750,
        author: "U.S. Department of Health and Human Services",
        license: "public domain",
        href: commons("Robert_F._Kennedy_Jr.,_official_portrait_(2025)_(cropped_3-4)_(b).jpg"),
      },
    },
    beats: [
      "Joe Rogan offers $100,000 to charity if vaccine scientist Peter Hotez will debate Robert F. Kennedy Jr. on his show.",
      "Within days, strangers pile on. Founders, investors, listeners. The pledges pass $2.6 million.",
      "The debate never happens. The pledges were only ever posts, and they scrolled away with everything else.",
    ],
    pledged: { amount: "$2.6M+", label: "pledged in posts" },
  },
  {
    key: "schwab",
    letter: "B",
    tab: "Schwab × Fridman",
    when: "Exhibit B · Not yet",
    title: "Fifty years running Davos. Three hours of follow-up questions.",
    nomination: "/podcasts/lex-fridman-podcast-680cae3c/guests/klaus-schwab-33ecac",
    left: {
      name: "Klaus Schwab",
      role: "Founder, World Economic Forum",
      photo: {
        src: "/images/about/cases/schwab.webp",
        width: 600,
        height: 750,
        author: "World Economic Forum",
        license: "CC BY-SA 2.0",
        href: commons("Klaus_Schwab_-_World_Economic_Forum_Annual_Meeting_2011.jpg"),
      },
    },
    right: {
      name: "Lex Fridman",
      role: "Lex Fridman Podcast",
      photo: {
        src: "/images/about/cases/fridman.webp",
        width: 272,
        height: 340,
        author: "Lex Fridman",
        license: "CC0",
        href: commons("Lex_Fridman_teaching_at_MIT_in_2018.png"),
      },
    },
    beats: [
      "Klaus Schwab founded the World Economic Forum in 1971 and led it for more than fifty years.",
      "Lex Fridman's interviews often run three hours or more. Long enough for every follow-up.",
      "Supporters and critics both have questions. Right now, the only place to ask is a reply box.",
    ],
  },
  {
    key: "aoc",
    letter: "C",
    tab: "AOC × Carlson",
    when: "Exhibit C · Not yet",
    title: "Opposite ends of American politics. One long table.",
    nomination: "/podcasts/the-tucker-carlson-show-cd0e8b6f/guests/alexandria-ocasio-cortez-6f5e39",
    left: {
      name: "Alexandria Ocasio-Cortez",
      role: "U.S. Representative",
      photo: {
        src: "/images/about/cases/aoc.webp",
        width: 600,
        height: 750,
        author: "Franmarie Metzler, U.S. House Office of Photography",
        license: "public domain",
        href: commons("Alexandria_Ocasio-Cortez_Official_Portrait.jpg"),
      },
    },
    right: {
      name: "Tucker Carlson",
      role: "The Tucker Carlson Show",
      photo: {
        src: "/images/about/cases/carlson.webp",
        width: 600,
        height: 750,
        author: "Gage Skidmore",
        license: "CC BY-SA 4.0",
        href: commons("Tucker_Carlson_(54670577849)_(cropped_2).jpg"),
      },
    },
    beats: [
      "Alexandria Ocasio-Cortez and Tucker Carlson speak to audiences that rarely hear the other side out.",
      "A long sit-down would let each make their case to people who usually tune them out.",
      "It hasn't happened. Nobody has turned it into an ask either of them can answer.",
    ],
  },
  {
    key: "amodei",
    letter: "D",
    tab: "Amodei × All-In",
    when: "Exhibit D · Not yet",
    title: "They've argued about each other. Not yet with each other.",
    nomination: "/podcasts/all-in-with-chamath-jason-sacks-friedberg-161a84b4/guests/dario-amodei-6adc01",
    left: {
      name: "Dario Amodei",
      role: "CEO, Anthropic",
      photo: {
        src: "/images/about/cases/amodei.webp",
        width: 600,
        height: 750,
        author: "TechCrunch",
        license: "CC BY 2.0",
        href: commons("Dario_Amodei_at_TechCrunch_Disrupt_2023_01_(cropped).jpg"),
      },
    },
    right: {
      name: "David Sacks",
      role: "Co-host, All-In",
      photo: {
        src: "/images/about/cases/sacks.webp",
        width: 322,
        height: 402,
        author: "The White House",
        license: "public domain",
        href: commons("David_Sacks_in_March_2025.jpg"),
      },
    },
    beats: [
      "Dario Amodei runs Anthropic and has argued in public that frontier AI needs guardrails.",
      "All-In co-host David Sacks has called Anthropic's approach fear-mongering.",
      "One episode would put both sides of the AI policy fight in the same room.",
    ],
  },
  {
    key: "thunberg",
    letter: "E",
    tab: "Thunberg × Rogan",
    when: "Exhibit E · Not yet",
    title: "The best-known climate activist, on podcasting's biggest stage",
    nomination: "/podcasts/the-joe-rogan-experience-684639a4/guests/greta-thunberg-748a2d",
    left: {
      name: "Greta Thunberg",
      role: "Climate activist",
      photo: {
        src: "/images/about/cases/thunberg.webp",
        width: 600,
        height: 750,
        author: "Kushal Das",
        license: "CC BY-SA 4.0",
        href: commons("Greta_Thunberg_in_May_2026_(cropped_3x4).jpg"),
      },
    },
    right: {
      name: "Joe Rogan",
      role: "The Joe Rogan Experience",
      photo: {
        src: "/images/about/cases/rogan.webp",
        width: 423,
        height: 529,
        author: "The White House",
        license: "public domain",
        href: commons("2026_Joe_Rogan_at_the_White_House_(cropped).jpg"),
      },
    },
    beats: [
      "Greta Thunberg started a school strike for the climate at 15. Within a year, millions had joined.",
      "The Joe Rogan Experience reaches one of the biggest audiences in podcasting.",
      "Her case, his questions, and three hours to get through them.",
    ],
  },
];

/**
 * The case files (no letter): five conversations the internet asked for that
 * never got made. One had $2.6 million pledged in posts; the rest are waiting
 * for someone to ask first. The tabs turn every ten seconds while the section
 * is on screen and the pointer is off it. Exhibits B to E link to their live
 * nomination; Exhibit A, which has none, shows its pledged figure instead.
 */
export const CASES = {
  title: "The conversations that keep not happening.",
  sub: "One had $2.6 million in pledges behind it and still never aired. The rest are waiting for someone to ask first.",
  tabsLabel: "Conversations that never happened",
  view: "View nomination",
  photos: "Photos via Wikimedia Commons:",
  files: CASE_FILES,
} as const;

export const GAP = {
  title: "Today, a few people. Here, everyone who shows up.",
  today: "Today",
  here: "On dLogos",
  rows: [
    { before: "A booker's inbox", after: "A named crowd, on the record" },
    { before: "An algorithm tuned for outrage", after: "A public count a host can see" },
    { before: "A comment under a clip", after: "Your question on the shortlist" },
  ],
} as const;

export type StepTag = "live" | "rolling";

export interface Step {
  key: string;
  name: string;
  who: string;
  body: string;
  tags: { label: string; kind: StepTag }[];
}

const STEPS: Step[] = [
  {
    key: "ask",
    name: "Ask",
    who: "one fan",
    body: "A fan names a guest and a show, and says why. The nomination gets its own public page.",
    tags: [{ label: "Live", kind: "live" }],
  },
  {
    key: "rally",
    name: "Rally",
    who: "the crowd",
    body: "Others add their vote, one per person, each with a name on it. A wish becomes a count.",
    tags: [{ label: "Live", kind: "live" }],
  },
  {
    key: "shape",
    name: "Shape",
    who: "the questions",
    body: "Anyone can file a question, and the crowd votes on those too. The agenda is argued before the booking.",
    tags: [{ label: "Live", kind: "live" }],
  },
  {
    key: "back",
    name: "Back",
    who: "the money",
    body: "Boosts put a nomination in front of more fans. Pledges, charged only if the episode happens, are rolling out.",
    tags: [
      { label: "Boost live", kind: "live" },
      { label: "Pledge rolling out", kind: "rolling" },
    ],
  },
  {
    key: "land",
    name: "Land",
    who: "the host",
    body: "The host sees the count, the top questions and every name behind them.",
    tags: [],
  },
];

export const HOW = {
  title: "One fan asks. A crowd shows up. The host gets proof.",
  steps: STEPS,
} as const;

export const NOW = {
  title: "Right now, in public.",
  totals: {
    nominations: "nominations",
    votes: "votes",
    speakers: "speakers",
    podcasts: "podcasts indexed",
  },
  totalsNote: "Live from dlogos.xyz, refreshed every 30 minutes.",
  votes: "votes",
  thisWeek: "this week",
  /** The label over each card's quote, by where the quote came from. */
  quote: { question: "Top question from fans", topic: "Top topic from fans", comment: "Why a fan voted" },
  filedByFan: "Filed by a fan",
  leftWithVote: "Left with a vote",
  /** The list's region name: the cards rotate through more nominations than are on screen. */
  listLabel: "Nominations with the most support, rotating",
  open: "Open the nomination",
  explore: "Explore every nomination",
  empty: "Open nominations are listed on Explore.",
} as const;

/** A founder line; `link` turns one phrase inside the text into an outbound link. */
export interface FounderLine {
  text: string;
  link?: { phrase: string; href: string };
}

export interface Founder {
  name: string;
  role: string;
  photo: string;
  lines: FounderLine[];
}

const FOUNDERS: Founder[] = [
  {
    name: "Ankit Bhatia",
    role: "Co-founder, CEO",
    photo: "/pitch/ankit-bhatia.jpg",
    lines: [
      { text: "2x founder, 2x podcaster, $14M+ raised" },
      { text: "Scaled Sapien to the #1 Ethereum dApp" },
      { text: "EECS, UC Berkeley" },
    ],
  },
  {
    name: "Brian Lowenstein",
    role: "Co-founder, COO",
    photo: "/pitch/brian-lowenstein.jpg",
    lines: [
      { text: "5x consumer tech founder across crowdfunding, media and blockchain" },
      {
        text: "Founded Third Brain, 30+ dialogues",
        link: { phrase: "Third Brain", href: "https://www.bethirdbrain.com/" },
      },
      { text: "MSMS, Kellogg. BS, Northwestern" },
    ],
  },
];

export const TEAM = {
  title: "We have built networks, hosted podcasts and grown communities.",
  founders: FOUNDERS,
} as const;

export interface Benefit {
  name: string;
  body: string;
}

/**
 * The public benefit, in the words of the company's own PBC note. Only the
 * established part is here: the governance constitution in that note
 * (Mission Guardians, the operating credo, the purpose statement) is proposed,
 * not adopted, so the page does not present it.
 */
const BENEFITS: Benefit[] = [
  {
    name: "Participatory agenda-setting",
    body: "Audiences organize demand before a conversation is recorded, alongside the hosts and guests who state their own.",
  },
  {
    name: "Constructive dialogue",
    body: "Incentives for valuable conversations across communities and viewpoints that might otherwise stay siloed.",
  },
  {
    name: "Public-benefit redistribution",
    body: "Some of the economic value participation generates can flow to vetted organizations that produce social benefit.",
  },
];

/**
 * The closing section (ς). The mission is its heading, set large and lit word
 * by word as it scrolls up the screen; the values follow, and the charter
 * closes the page.
 */
export const VALUES = {
  mission: { label: "Our mission", text: "To catalyze valuable conversations." },
  values: [
    {
      name: "Potlucking",
      body: "Every voice brings a dish. No one holds the menu; the community decides what gets served.",
    },
    {
      name: "Intellectual humility",
      body: "Curiosity over certainty. We show our sources, invite correction and change our minds in public.",
    },
    {
      name: "Compassionate free speech",
      body: "We do not pick which conversations deserve to happen. We show what people ask for, including asks we would argue with.",
    },
  ],
  charter: {
    title: { lead: "Accountable to a", accent: "public benefit", tail: "not only to shareholders." },
    body: "dLogos is legally a public benefit corporation. Its public benefit is the civic infrastructure it builds: giving people agency over which important conversations happen, what gets discussed, and where the resulting economic value flows. Financial returns sustain and scale that purpose.",
    seal: { ring: "Public benefit corporation", greek: "ΔΙΑΛΟΓΟΣ", name: "dLogos", mark: "PBC" },
    benefits: BENEFITS,
  },
} as const;

/**
 * The vision page's five orbs (app/(standalone)/links/_components/field), in
 * their order: speaker gold, show violet, fans teal, beneficiary blue, sponsor
 * coral. On this page they are named for the role each plays.
 */
export type MarketNode = FieldNodeKey;

export interface MarketRole {
  node: MarketNode;
  name: string;
  /** Finishes the sentence the name starts: "Fans bring ...". */
  line: string;
}

/** Chip order: fans first, as the rest of the page reads. */
const MARKET_ROLES: readonly MarketRole[] = [
  { node: "fans", name: "Fans", line: "bring attention, questions and a name on the record. They get the episode they asked for." },
  { node: "show", name: "Hosts", line: "bring the mic. They get proof an episode will land, before they book it." },
  { node: "speaker", name: "Guests", line: "bring time and ideas. They get a room that's already listening." },
  { node: "beneficiary", name: "Causes", line: "bring a reason to give. They get funding tied to moments people care about." },
  { node: "sponsor", name: "Sponsors", line: "bring capital. They get their name on a conversation people asked for." },
];

/**
 * Where this goes (no letter): the discourse market, after the charter. The
 * orb field is the vision page's; hovering or tapping an orb, or choosing a
 * role below it, shows what that role brings and gets.
 */
export const MARKET = {
  eyebrow: "Where this goes",
  title: { lead: "The internet built markets for capital, labor, attention and prediction.", accent: "Conversation is next." },
  body: "We call it a discourse market: one network where fans, hosts, guests, causes and sponsors meet around the conversations people ask for.",
  ladder: [
    { when: "Now", what: "A petition for conversations" },
    { when: "Next", what: "Crowdfunding for conversations" },
    { when: "Later", what: "A market for conversations" },
  ],
  fieldLabel: "The discourse market: fans, hosts, guests, causes and sponsors around one conversation",
  rolesLabel: "Roles in the discourse market",
  /** Follows the role's name in each orb's accessible name: "Fans. Show what they bring and get." */
  hitHint: "Show what they bring and get.",
  roles: MARKET_ROLES,
} as const;

/** Flattens every string in the copy tables, for the guard test. */
export function allCopyStrings(): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v as Record<string, unknown>).forEach(walk);
  };
  walk({ SPINE, NAV, HERO, ASKS, NAME, RECORDING, LINEAGE, CASES, GAP, HOW, NOW, TEAM, VALUES, MARKET });
  return out;
}
