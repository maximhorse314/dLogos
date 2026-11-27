import type { SponsorTier } from "@/lib/nomination/sponsorTiers";
import { SPONSOR_CONTACT_EMAIL } from "./brief";
import { CAMPAIGN_BASIS, HOST_READ_CPM, SLOTS_PER_PAGE, formatUsd, priceOf } from "./estimate";

/**
 * /sponsors copy: the "Sponsors" design (Claude Design export "Logos Sponsors
 * Node Pages", 2026-10-06), revised with TJ's review. Register rules:
 * docs/german-copy.md (pinned by `__tests__/content.test.ts`).
 *
 * Every figure here is either a live read (the page passes it in), a price
 * from the tier registry, or a number with its source beside it. The
 * placement mockups show "Your brand" where a sponsor goes; no real company
 * is shown as a sponsor.
 */

export const CONTACT_EMAIL = SPONSOR_CONTACT_EMAIL;

export interface CompareRow {
  k: string;
  v: string;
}

export const AD_ROWS: CompareRow[] = [
  { k: "Disruptive.", v: "A 60-second read cuts into the conversation the listener came for." },
  { k: "Interrupting.", v: "Sold after the episode is booked. Read mid-roll, with the thumb already on skip." },
  { k: "Forgotten.", v: "Gone when the read ends. No page, no link, no record you were there." },
];

export const SPONSOR_ROWS: CompareRow[] = [
  {
    k: "Additive.",
    v: "Fans asked for this conversation. You helped make it happen. Your name is part of the story, not a break in it.",
  },
  {
    k: "Lasting.",
    v: "Your plate sits on the nomination page from signing until the episode airs, and stays after.",
  },
  {
    k: "Associative.",
    v: "You are tied to the guest, the show and the fans who asked for them, in public, with a link back.",
  },
];

export interface ReachPoint {
  who: string;
  body: string;
}

/** Who sees a sponsor's name, one line each. */
export const REACH: ReachPoint[] = [
  {
    who: "The fans who asked",
    body: "Every vote is a named person who wants this conversation. Your name sits beside theirs on the page.",
  },
  {
    who: "Their followers",
    body: "Fans share the page to X and beyond. Every share is a new reader for the page your name is on.",
  },
  {
    who: "The show",
    body: "We pitch the host with the votes, the questions and the sponsors behind them. Your name is in the ask.",
  },
];

export interface ProofStat {
  figure: string;
  label: string;
}

export const PROOF: ProofStat[] = [
  { figure: "250K+", label: "impressions from one fan campaign, with no paid ads" },
  { figure: "800+", label: "votes for one guest in 72 hours" },
  { figure: "1M+", label: "organic impressions across two campaigns, from 2,045 votes" },
];

export const PROOF_SOURCE = `Reported by dLogos for the ${CAMPAIGN_BASIS.lily.name} campaign (${CAMPAIGN_BASIS.lily.when}) and the Richard Heart campaign. Impressions count views, not unique people.`;

export type Tone = "teal" | "coral" | "violet" | "gold";

export interface Step {
  n: string;
  who: string;
  tone: Tone;
  title: string;
  body: string;
}

export const STEPS: Step[] = [
  {
    n: "01",
    who: "Fans",
    tone: "teal",
    title: "A conversation gets named.",
    body: "Someone spots a conversation worth having: one guest, one show. Fans vote, ask questions and suggest topics on its public page.",
  },
  {
    n: "02",
    who: "You",
    tone: "coral",
    title: "You back it.",
    body: "Sponsors back conversations with high engagement value. Choose a tier. Send a logo, a link and one sentence on why.",
  },
  {
    n: "03",
    who: "The show",
    tone: "violet",
    title: "The host sees a funded ask.",
    body: "dLogos pitches the host with the votes, the questions and the sponsors behind them. Demand and backing, on one page.",
  },
  {
    n: "04",
    who: "The guest",
    tone: "gold",
    title: "The episode happens.",
    body: "Your credit stays on the page after the episode airs.",
  },
];

export interface Placement {
  title: string;
  body: string;
  caption: string;
}

export const PLACEMENTS: Placement[] = [
  {
    title: "Presented-by strip",
    body: "A gold strip above the guest and the show, before anything else on the page. Presenting tier only.",
    caption: "Nomination page, above the fold",
  },
  {
    title: "Campaign made possible by",
    body: "A card per sponsor: logo, tagline, your note on why, a link to your site. Sized by tier.",
    caption: "Nomination page, sponsors section",
  },
  {
    title: "The share card",
    body: "The 1200\u00a0×\u00a0630 image fans post to X from the page carries the presenting plates.",
    caption: "Share card, 1200\u00a0×\u00a0630",
  },
  {
    title: "The host pitch",
    body: "The page’s live numbers and its sponsors, sent to the host or producer.",
    caption: "Host pitch, email",
  },
];

export interface TierCopy {
  name: string;
  items: string[];
  cta: string;
}

export const TIER_COPY: Record<SponsorTier, TierCopy> = {
  gold: {
    name: "Above the fold",
    items: [
      "Presented-by strip above the guest and the show",
      "Gold card with your tagline and your note on why",
      "Your plate on the share card fans post",
      "Named in the host pitch",
      "First right on the next nomination for the same guest",
    ],
    cta: "Ask about presenting",
  },
  silver: {
    name: "On the page",
    items: ["Silver card with logo, tagline and your note on why", "A link to your site", "Named in the host pitch"],
    cta: "Ask about silver",
  },
  bronze: {
    name: "In the list",
    items: ["Bronze card with logo, name and link", "Named in the host pitch"],
    cta: "Ask about bronze",
  },
};

export const TIERS_LEDE = `${SLOTS_PER_PAGE} slots on each page. Presenting sponsors are the only ones above the fold and on the share card.`;
export const TIERS_NOTE = "Prices are starting points. Terms are set per nomination and written before anything goes live.";

export interface Metric {
  name: string;
  body: string;
}

export const METRICS: Metric[] = [
  { name: "Impressions", body: "Nomination page views, counted from the day you go live." },
  {
    name: "Effective CPM",
    body: "Your price divided by impressions, per thousand. Recalculated weekly as the page grows.",
  },
  { name: "Share-card views", body: "Views on fan posts to X that carry your plate. Presenting tier only." },
  { name: "Clicks", body: "Visit-site clicks from your card and plate, with your UTM." },
  { name: "Days live", body: "From signing until the episode airs, and after. Months, not one minute." },
  {
    name: "Audience fit",
    body: "Every voter is a named fan of the guest or the show. You see who, not a demographic bucket.",
  },
];

/** The report section's worked example, set against the sourced host-read CPM. */
export const REPORT_EXAMPLE = `Pricing follows views, so your effective CPM stays flat as the page grows. A typical 60-second host-read runs $${HOST_READ_CPM.low} to $${HOST_READ_CPM.high} CPM and is gone in a minute.`;

export interface NextStep {
  n: string;
  title: string;
  body: string;
}

export const NEXT_STEPS: NextStep[] = [
  {
    n: "1",
    title: "Tell us who you want to reach.",
    body: "A guest, a show, a topic, or the customer you want in the room. One paragraph is enough.",
  },
  {
    n: "2",
    title: "We send nominations with live demand.",
    body: "Three to five pages that fit, each with its current votes, expected reach and open slots.",
  },
  {
    n: "3",
    title: "Pick a tier. Send the logo. Go live.",
    body: "Terms are written per nomination. You are on the page the day they are signed.",
  },
];

export interface FaqItem {
  q: string;
  a: string;
}

export const FAQ: FaqItem[] = [
  {
    q: "What does a sponsorship cost?",
    a: `Presenting starts at ${formatUsd(priceOf("gold"))}, silver at ${formatUsd(priceOf("silver"))} and bronze at ${formatUsd(priceOf("bronze"))}, per nomination. Those are starting points. Terms are written per nomination before anything goes live.`,
  },
  {
    q: "What if the episode never happens?",
    a: "The host decides who comes on, and dLogos cannot promise a booking. Your placements run on the page for the term you agree, whether or not the episode books, and the weekly report shows what they reached.",
  },
  {
    q: "Can I choose the guest or the show?",
    a: "Yes. Name a nomination that already exists, or a guest and a show you want to see together. If the pairing has no page yet, we can start one.",
  },
  {
    q: "How do you count impressions?",
    a: "Views of the nomination page, plus views of fans’ posts on X that carry your plate. We report them every week from the page’s analytics and from post analytics on X.",
  },
  {
    q: "Can a nomination have more than one sponsor?",
    a: `Yes. Each page has ${SLOTS_PER_PAGE} slots: 3 presenting, 5 silver and 3 bronze. Presenting sponsors are the only ones above the fold.`,
  },
  {
    q: "Which conversations can I sponsor?",
    a: "Any live nomination on dLogos. Browse them on Explore, or use the estimator on this page to rank them by the topics your customers care about.",
  },
];

/** The brief form's own words. */
export const BRIEF = {
  title: "Request a sponsor brief.",
  lede: "Tell us about the brand. We reply with live nominations that fit, their current numbers and the open slots.",
  sent: "Sent. We’ll reply with nominations that fit.",
} as const;
