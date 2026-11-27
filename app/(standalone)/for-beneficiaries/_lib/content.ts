import { PLEDGE_EXPIRY_WINDOW_DAYS, estimatePledgeFeeCents } from "@/lib/pledging/shared";
import { PLEDGE_CONTACT_EMAIL } from "@/lib/pledging/copy";
import { formatDollars } from "../../_audience/format";

/**
 * /for-beneficiaries copy: the "For causes" design (Claude Design export "Node
 * Pages Beneficiaries", 2026-10-06), sharpened: three sections folded into the
 * rest, every claim checked against what dlogos.xyz does today. Every string
 * the page renders lives here, so `__tests__/content.test.ts` can hold all of
 * it to docs/german-copy.md and to pledging's own rules (`lib/pledging/copy.ts`):
 * fees in dollars, never a rate; the charge waits for the episode to be
 * PUBLISHED; deductibility only ever denied.
 *
 * WHAT IS LIVE AND WHAT IS NOT, which the page says in so many words: a cause
 * standing beside a nomination, and fans pledging to it, are a pilot. The
 * Pledges section of a nomination page renders only where the pledging pilot
 * is on, which is not dlogos.xyz yet, and charging is not switched on anywhere.
 * The campaign panel and the scattered asks are examples and are labelled so;
 * the facts are linked; the hero's conversations and fans are live.
 */

export interface Fact {
  figure: string;
  label: string;
  source: { name: string; url: string };
}

/** Each figure as its source page stated it on 2026-10-06. */
export const FACTS: Fact[] = [
  {
    figure: "2,000+",
    label: "new petitions start on Change.org every day, by its own count.",
    source: { name: "Change.org", url: "https://llms.change.org/change-org-impact-and-proof-points" },
  },
  {
    figure: "167M",
    label: "Americans 12+ listened to or watched a podcast last month.",
    source: { name: "Edison Research", url: "https://www.edisonresearch.com/the-infinite-dial-2026/" },
  },
  {
    figure: "$50M+",
    label: "a week moves through GoFundMe and Classy fundraisers, by GoFundMe’s count.",
    source: { name: "GoFundMe", url: "https://www.gofundme.com/c/social-fundraising-on-gofundme" },
  },
];

export interface ScatteredAsk {
  source: "X" | "Email" | "YouTube" | "Reddit" | "Discord" | "Change.org";
  text: string;
}

/** Asks for a cause's attention, and fans asking where to give. Examples, not quotes. */
export const ASKS: ScatteredAsk[] = [
  { source: "Email", text: "Our spring appeal: please give before the 30th" },
  { source: "X", text: "Please share our awareness week post" },
  { source: "YouTube", text: "That episode made me care. Now what?" },
  { source: "Reddit", text: "Which charities work on this?" },
  { source: "Change.org", text: "Sign our petition and share it" },
  { source: "Discord", text: "anyone know an org doing real work here?" },
  { source: "Email", text: "Your support matters now more than ever" },
];

export interface Pillar {
  n: string;
  title: string;
  body: string;
  gain: string;
  pilot?: boolean;
}

export const PILLARS: Pillar[] = [
  {
    n: "01",
    title: "Awareness",
    body: "Your name, logo and mission sit on the nomination page, in front of everyone who votes, asks or shares.",
    gain: "Reach into audiences who already care about your issue.",
  },
  {
    n: "02",
    title: "Brand equity",
    body: "Your cause is seen beside a guest, a show and a conversation people want, and beside every supporter who backs it.",
    gain: "Credibility by association, earned in public.",
  },
  {
    n: "03",
    title: "Donations",
    pilot: true,
    body: "Fans who want the conversation pledge to your cause. A pledge is charged only if the episode is published.",
    gain: "Giving tied to a moment people are excited about.",
  },
];

export type Status = "Live" | "Pilot" | "Planned";
export type Tone = "gold" | "blue" | "teal" | "violet";

export interface Step {
  n: string;
  legend: string;
  tone: Tone;
  status: Status;
  title: string;
  body: string;
}

export const STEPS: Step[] = [
  {
    n: "1",
    legend: "The ask",
    tone: "gold",
    status: "Live",
    title: "Pick a conversation people already want.",
    body: "We bring you a short list of open nominations that fit your mission, picked by hand. Each has a guest, a show and a public count of the people asking.",
  },
  {
    n: "2",
    legend: "Your cause",
    tone: "blue",
    status: "Pilot",
    title: "Stand beside the ask.",
    body: "Your organization appears on the nomination page with its name, logo, mission and EIN. We verify registered 501(c)(3) status before a cause goes live.",
  },
  {
    n: "3",
    legend: "The fans",
    tone: "teal",
    status: "Pilot",
    title: "Fans back your cause.",
    body: `Fans who want the conversation pledge to your cause. Their card is saved now and charged only if the episode is published within ${PLEDGE_EXPIRY_WINDOW_DAYS} days.`,
  },
  {
    n: "4",
    legend: "Keep it loud",
    tone: "violet",
    status: "Live",
    title: "Keep it in the feed.",
    body: "Share cards, clips and updates keep your cause in front of people week after week. Bring in more voices as it builds: experts, creators and supporters with audiences of their own.",
  },
];

/** The campaign panel's nominations. Examples: the names are invented and the panel says so. */
export interface CampaignAsk {
  key: string;
  guest: string;
  show: string;
  topic: string;
  /** Votes the example nomination starts with. */
  votes: number;
}

export const CAMPAIGN_ASKS: CampaignAsk[] = [
  { key: "health", guest: "Ana Reyes", show: "Longevity Lab", topic: "Health research", votes: 1284 },
  { key: "climate", guest: "Kwame Osei", show: "The Climate Desk", topic: "Climate and energy", votes: 906 },
  { key: "money", guest: "Dana Liu", show: "Open Ledger", topic: "Financial literacy", votes: 531 },
];

export interface CampaignVoice {
  key: string;
  label: string;
  /** What this voice adds, one word. */
  note: string;
  how: string;
  /** Votes the example credits this voice with. */
  votes: number;
  /** The line the result card shows once the voice is in. */
  chip: string;
}

export const CAMPAIGN_VOICES: CampaignVoice[] = [
  { key: "founder", label: "Your founder", note: "Credibility", how: "Nominated as the guest", votes: 140, chip: "Your founder, nominated as the guest" },
  { key: "research", label: "A researcher you fund", note: "Depth", how: "Adds the hard questions", votes: 180, chip: "Your researcher added 6 questions" },
  { key: "story", label: "Someone you’ve helped", note: "Heart", how: "Shares their story", votes: 260, chip: "A first-hand story, shared" },
  { key: "star", label: "A well-known supporter", note: "Reach", how: "Posts the share card", votes: 900, chip: "A known supporter posted the card" },
];

export interface VoiceWay {
  n: string;
  title: string;
  body: string;
}

export const VOICE_WAYS: VoiceWay[] = [
  { n: "01", title: "Nominate them as the guest", body: "Your expert becomes the ask. Fans vote to get them on the show." },
  {
    n: "02",
    title: "Ask what your mission needs asked",
    body: "File the questions your work raises. They rank on the same board as the fans’ questions.",
  },
  { n: "03", title: "Feature their take", body: "Their comments run on the nomination page and in the clips and posts we make around it." },
  {
    n: "04",
    title: "Ask them to post the share card",
    body: "One post from a known name brings a new audience to vote, and to see your cause beside the ask.",
  },
];

export interface LifecycleStep {
  n: string;
  title: string;
  status: Status;
  body: string;
}

/** A pledge from saved card to released funds. Charging is not switched on anywhere yet: Planned. */
export const LIFECYCLE: LifecycleStep[] = [
  { n: "1", title: "Pledged", status: "Pilot", body: "A fan pledges. The card is saved, nothing is charged." },
  { n: "2", title: "Public", status: "Pilot", body: "The pledge shows beside the ask, with your name." },
  { n: "3", title: "Published", status: "Pilot", body: `The host publishes the episode within ${PLEDGE_EXPIRY_WINDOW_DAYS} days.` },
  { n: "4", title: "Charged", status: "Planned", body: "Saved cards are charged, less the platform fee." },
  { n: "5", title: "Released", status: "Planned", body: "The earmarked amount is released to your organization." },
];

/** The platform fee on a pledge of `dollars`, from the one fee function the pledge flow charges with. */
export function feeOn(dollars: number): string {
  return formatDollars(estimatePledgeFeeCents(dollars * 100));
}

export interface FaqItem {
  q: string;
  a: string;
}

export const FAQ: FaqItem[] = [
  {
    q: "Who can be a beneficiary?",
    a: "Registered 501(c)(3) nonprofits, in this first version. We verify that status before a cause goes live on a nomination.",
  },
  {
    q: "How is a beneficiary picked?",
    a: "Today the dLogos team picks each nomination’s beneficiary by hand; later the show will. The strongest case is support you can show: your people voting, your voices nominated or asking questions, and a clear fit with the conversation. Bring it to us on a call.",
  },
  {
    q: "When is a backer’s card charged?",
    a: `Only if the episode is published within ${PLEDGE_EXPIRY_WINDOW_DAYS} days of the pledge. Until then the card is saved and no money is held. Pledging is a pilot and is not live on dlogos.xyz yet.`,
  },
  {
    q: "What if the episode is never published?",
    a: `No one is charged. A pledge expires uncharged after ${PLEDGE_EXPIRY_WINDOW_DAYS} days, and a backer can renew it once before it lapses. You keep the reach: everyone who voted, shared or pledged saw your name beside the ask.`,
  },
  {
    q: "What does dLogos take?",
    a: `A platform fee, taken only when a pledge is charged: ${feeOn(10)} on a $10 pledge and ${feeOn(50)} on a $50 pledge. The fee is not final, and a pledge that expires costs no one anything.`,
  },
  {
    q: "Are pledges tax-deductible?",
    a: "Pledges are not tax-deductible. dLogos is not a charity, and it releases each backer’s earmarked contribution to your organization as the backer’s agent. Each backer’s name and amount are shared with you for your records, even when the backer hides them publicly.",
  },
  {
    q: "Do we control the conversation?",
    a: "No. Your cause stands beside the ask. It does not set the questions or what the guest says, and the guest and host owe you nothing. Your voices can add questions like any fan.",
  },
];

/** Every other string the page renders, by section. */
export const COPY = {
  eyebrow: "For Beneficiaries",
  hero: {
    titleLead: "Attach your cause to",
    titleTail: "important conversations.",
    lede: "Drive awareness, brand equity and donations by standing behind the podcast episodes people are already asking for.",
    primary: "Book a call",
    secondary: "Try a campaign",
    note: "Causes and pledging are in a pilot. Nothing is charged on dlogos.xyz today.",
  },
  problem: {
    title: "Today, a cause asks into the noise.",
    lede: "An appeal has no audience of its own. It competes with every other ask in the feed, and people give on a page nobody else sees.",
    panelLabel: "Your cause",
    examples: "Examples",
    scattered: (platforms: number) => `Spread across ${platforms} platforms. Each ask competes alone.`,
    gathered: "Beside one conversation people want.",
    count: (n: number) => `${n} asks`,
    panelAria: (count: number, platforms: number) =>
      `${count} example asks posted on ${platforms} different platforms, gathered beside one conversation people want.`,
  },
  gains: {
    title: "Stand behind the conversations people want.",
    lede: "We match your cause to nominations that fit your mission, put your name beside them, and help you rally your people behind the ask.",
    gainLabel: "For you",
    pilot: "Pilot",
    footnote: "Causes join nomination pages through the pilot, one nomination at a time, matched with the dLogos team.",
  },
  how: {
    title: "How it works.",
    lede: "Four steps. Each one says whether it runs today.",
    live: (nominations: string, votes: string) => `Live on dLogos: ${nominations} nominations, ${votes} votes`,
  },
  campaign: {
    eyebrow: "Make the case",
    title: "Campaign to be named the beneficiary.",
    lede: "The strongest case for your cause is support you can show. Rally your people, call in the voices who speak for your mission, and watch the case build. Try it.",
    pickLabel: "1 · Pick the ask",
    pickHint: "fits your mission",
    rallyLabel: "2 · Rally your people",
    reached: (n: string) => `${n} reached`,
    rallyHelp: "Your newsletter, members and socials. One email with the nomination link does most of it.",
    rallyAssumption: "Assumes about 1 in 8 of them vote.",
    voicesLabel: "3 · Call in voices",
    voicesHint: "pick any",
    resultLabel: "Nomination page",
    example: "Example",
    getOn: (guest: string, show: string) => `Get ${guest} on ${show}`,
    votesLabel: "votes",
    addedLabel: "from your campaign",
    strengthLabel: "Strength of your case",
    seatLabel: "Beneficiary",
    seatOpen: "Your organization?",
    seatOpenSub: "Build your case to stand beside this ask",
    seatReady: "Your organization",
    seatReadySub: "Ready to pitch. 501(c)(3) status is verified before a cause goes live.",
    note: "Example names and counts. Today the dLogos team picks each nomination’s beneficiary by hand; later the show will. A campaign like this is the case you bring us.",
    cta: "Pitch us your campaign",
    lines: {
      start: "Rally your people, then bring in a voice or two.",
      building: "Good start. A voice who speaks for your mission adds the most.",
      close: "Close. One more push and this is a strong case.",
      ready: "A strong case: real support, real voices, a clear fit.",
    },
  },
  voices: {
    eyebrow: "Your voices",
    title: "Put your experts in the guest chair.",
    lede: "The people who know your issue best rarely get the big microphone. Nominate your researcher, your founder, or someone whose life your work changed.",
  },
  pledge: {
    title: "Reach from day one. Donations if the episode is published.",
    lede: `Your name is in front of every voter and sharer from the moment you stand beside the ask. Pledges come on top, charged only if the episode is published within ${PLEDGE_EXPIRY_WINDOW_DAYS} days of each pledge.`,
    window: `${PLEDGE_EXPIRY_WINDOW_DAYS} days from each pledge`,
    eitherWay: "Either way, you keep the reach.",
    ifPublished: "If the episode is published",
    ifPublishedBody: "Pledges are charged and released to your organization.",
    ifNot: "If it is not",
    ifNotBody: "No one is charged. Every voter, sharer and backer has still seen your cause.",
  },
  faq: { title: "Questions causes ask." },
  close: {
    title: "Put your cause where the attention already is.",
    lede: "Tell us your mission. We come back with the nominations where your name fits, and how to rally behind them.",
    primary: "Book a call",
    secondary: "See what people are asking for",
    emailLead: "Or write to",
    fans: "Fans who voted on dLogos recently.",
  },
  header: {
    vision: "The vision",
    shows: "For shows",
    explore: "Explore nominations",
    call: "Book a call",
  },
} as const;

/** Where a cause reaches a person: the address the footer and the pledge emails use. */
export const CONTACT_EMAIL = PLEDGE_CONTACT_EMAIL;
