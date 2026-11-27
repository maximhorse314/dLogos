/**
 * /for-guests copy: the "For guests" design (Claude Design export "Node Pages
 * Guests", 2026-10-06), cut down to what a guest needs on the way to their
 * page. Register rules: docs/german-copy.md (pinned by
 * `__tests__/content.test.ts`).
 *
 * Two panels stay illustrations on purpose, and say so on the page: the asks
 * scattered across platforms (examples of what fans post, not quotes) and the
 * pitch email. Everything else on the page is live data or a linked source.
 */

export interface Fact {
  figure: string;
  label: string;
  source: { name: string; url: string };
}

/** Real petitions, counts floored to what each page showed on 2026-10-06. */
export const FACTS: Fact[] = [
  {
    figure: "3,600+",
    label: "signatures asking Joe Rogan to invite Jimmy Akin.",
    source: {
      name: "Change.org",
      url: "https://www.change.org/p/invite-jimmy-akin-to-be-a-guest-on-the-joe-rogan-experience-podcast",
    },
  },
  {
    figure: "660+",
    label: "signatures on a 2025 petition for Pierre Poilievre to go on Joe Rogan.",
    source: {
      name: "Change.org",
      url: "https://www.change.org/p/poilievre-go-on-joerogan-s-podcast-petition-by-mark-slapinski",
    },
  },
];

export interface ScatteredAsk {
  source: "X" | "Email" | "YouTube" | "Reddit" | "Discord" | "Change.org";
  text: string;
}

/** The kind of asks fans post today, wherever they post them. Examples, not quotes. */
export const ASKS: ScatteredAsk[] = [
  { source: "X", text: "You need to go on Rogan" },
  { source: "Email", text: "Have you thought about having her on?" },
  { source: "YouTube", text: "Get this man on a bigger podcast" },
  { source: "Change.org", text: "Go on Joe Rogan’s podcast" },
  { source: "Reddit", text: "Who should she talk to next?" },
  { source: "Discord", text: "tag the host, she’d be perfect" },
  { source: "X", text: "Would listen to him and Lex for hours" },
];

export interface PagePoint {
  n: string;
  title: string;
  body: string;
}

/** What a guest's page gives them, one line each, beside the live page. */
export const PAGE_POINTS: PagePoint[] = [
  { n: "01", title: "Proof", body: "The shows that want you, ranked by votes. Put the link in any pitch." },
  { n: "02", title: "Prep", body: "The questions fans want asked, ranked, before you sit down." },
  { n: "03", title: "Reach", body: "The fans behind each ask, by name. Every share carries your name to their followers." },
];

export interface Pitch {
  key: "cold" | "nominated";
  label: string;
  subject: string;
  body: string;
  sign: string;
}

/** The pitch toggle. An example: the counts below are illustrative and labelled so. */
export const PITCHES: Pitch[] = [
  {
    key: "cold",
    label: "Cold pitch",
    subject: "Guest idea for the show",
    body: "Hi, I’m a big fan of the show and I think your audience would love a conversation about my new book. I’ve been on a few podcasts and I’m a strong speaker. Would you be open to having me on?",
    sign: "Thanks for considering. Links below.",
  },
  {
    key: "nominated",
    label: "With your nomination",
    subject: "1,284 people asked for this conversation",
    body: "Hi, 1,284 people nominated me for your show on dLogos. Here is the count, and what they want asked. I’d like to have that conversation, and I’ll share the episode with my audience when it airs.",
    sign: "Nomination link below.",
  },
];

export const PITCH_PROOF = {
  votes: 1284,
  questions: 46,
  topAsk: "What did the data actually show in year two?",
};

export interface FaqItem {
  q: string;
  a: string;
}

export const FAQ: FaqItem[] = [
  {
    q: "Is there already a page for me?",
    a: "If fans have nominated you, yes. Every nominated person has a public speaker page, and the directory holds many other public figures too. Search your name or @handle to find yours.",
  },
  {
    q: "Can I ask for a show myself?",
    a: "Yes. Start a nomination with your name and the show you want, then share it with your audience. Each person who votes adds to the public count.",
  },
  {
    q: "Does this get me booked?",
    a: "No. The host decides who comes on. A nomination makes the demand visible and countable, so you and the host both see how many people asked and what they want discussed.",
  },
  {
    q: "What does it cost?",
    a: "Nothing. Your page, the nominations for you and their share cards are free.",
  },
  {
    q: "Do I control what gets asked?",
    a: "Fans file and vote on the questions, and the host runs the conversation. You can read the whole list before you sit down.",
  },
  {
    q: "What if I don’t want a nomination to exist?",
    a: "Write to team@dlogos.xyz with a link to the page and tell us what you want changed. A nomination shows that people asked. It never obliges you to anything.",
  },
];
