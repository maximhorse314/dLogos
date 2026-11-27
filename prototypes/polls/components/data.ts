import type { Poll } from "./types";

/*
 * Polls are not a shipped product feature. Everything here is illustrative:
 * questions, splits, vote counts, close dates and outcomes are invented so the
 * widget has something real-shaped to render. The shows and guests named are
 * real platform entities; polls are attributed to a show or to dLogos
 * editorial, never to a named person, so no words are put in anyone's mouth.
 *
 * Adapted from the "dLogos website and product" design corpus (app/polls.js),
 * copy trimmed to the register in docs/german-copy.md.
 *
 * Relative times ("Closes tomorrow") resolve against this frozen snapshot,
 * never Date.now(), so SSR and client agree and the cards do not silently
 * relabel themselves as the prototype ages.
 */
export const SNAPSHOT_AT = "2026-08-05";

export const POLLS: Poll[] = [
  {
    id: "jre-push",
    kind: "guest",
    by: "The Joe Rogan Experience",
    question: "Which nomination should this room push hardest this week?",
    stake: "Winner takes the featured slot on the show page.",
    options: [
      { label: "Richard Heart", pct: 46 },
      { label: "Lily Tang Williams", pct: 38 },
      { label: "Michael Saylor", pct: 16 },
    ],
    votes: 1841,
    closesAt: "2026-08-09",
  },
  {
    id: "saylor-mic",
    kind: "guest",
    by: "dLogos editorial",
    question: "Which mic should Saylor take first?",
    stake: "Top pick gets the room opened and outreach drafted.",
    options: [
      { label: "The Joe Rogan Experience", pct: 49 },
      { label: "Lex Fridman Podcast", pct: 34 },
      { label: "Relentless", pct: 17 },
    ],
    votes: 734,
    closesAt: "2026-08-06",
  },
  {
    id: "lily-open",
    kind: "format",
    by: "The Joe Rogan Experience",
    question: "What should Lily Tang Williams open with?",
    stake: "Top answer goes into the brief the host reads.",
    options: [
      { label: "Leaving China at 24", pct: 58 },
      { label: "Free speech on campus", pct: 27 },
      { label: "Running for office", pct: 15 },
    ],
    votes: 296,
    closesAt: "2026-08-07",
  },
  {
    id: "saylor-format",
    kind: "format",
    by: "The Joe Rogan Experience",
    question: "Best format for a Saylor episode?",
    stake: "Sets the format the room pitches to the show.",
    options: [
      { label: "Classic three-hour long-form", pct: 52 },
      { label: "Debate: Saylor vs a skeptic", pct: 41 },
      { label: "Fan-question AMA", pct: 7 },
    ],
    votes: 512,
    closesAt: "2026-08-12",
  },
  {
    id: "elon-question",
    kind: "format",
    by: "Relentless",
    question: "One question Elon has to answer on Relentless?",
    stake: "The top question is read on air, credited to its author.",
    options: [
      { label: "The succession plan for Tesla", pct: 41 },
      { label: "What he got wrong about 2025", pct: 38 },
      { label: "The honest Mars timeline", pct: 21 },
    ],
    votes: 1187,
    closesAt: "2026-08-10",
  },
  {
    id: "lex-length",
    kind: "format",
    by: "Lex Fridman Podcast",
    question: "How long should the next long-form run?",
    stake: "Sets the shape of the next crowd-booked episode.",
    options: [
      { label: "Four hours, no cuts", pct: 46 },
      { label: "Two hours, tighter", pct: 39 },
      { label: "Split into two parts", pct: 15 },
    ],
    votes: 862,
    closesAt: "2026-08-11",
  },
  {
    id: "cause-spotlight",
    kind: "cause",
    by: "dLogos editorial",
    question: "Which cause takes the next Explore spotlight?",
    stake: "Winning cause holds the spotlight for a month.",
    options: [
      { label: "AI safety research", pct: 44 },
      { label: "Mental health access", pct: 33 },
      { label: "Climate and clean energy", pct: 23 },
    ],
    votes: 926,
    closesAt: "2026-08-15",
  },
  {
    id: "smil-parts",
    kind: "format",
    by: "Dwarkesh Podcast",
    question: "Should the Vaclav Smil episode be a two-parter?",
    stake: "Decided the episode's shape before booking.",
    options: [
      { label: "Two parts: energy, then food", pct: 63, won: true },
      { label: "One long session", pct: 29 },
      { label: "Host's call", pct: 8 },
    ],
    votes: 1104,
    closesAt: "2026-07-19",
    resolved: true,
    outcome: "Booked as a two-parter.",
  },
  {
    id: "jre-cause",
    kind: "cause",
    by: "The Joe Rogan Experience",
    question: "Where should this room's cause slice route?",
    stake: "Locked the cause tied to the episode.",
    options: [
      { label: "Open source education", pct: 54, won: true },
      { label: "Mental health access", pct: 31 },
      { label: "Climate and clean energy", pct: 15 },
    ],
    votes: 617,
    closesAt: "2026-07-22",
    resolved: true,
    outcome: "The room routed $4,200 to open source education.",
  },
];

/** Every user-facing string on the index page, in one place so tests can scan it. */
export const POLLS_COPY = {
  eyebrow: "Polls",
  title: "Hosts ask. The room answers.",
  sub: "Every poll settles something: the next guest, the shape of the episode, where the cause slice goes.",
  empty: "Nothing here right now.",
  searchPlaceholder: "Search polls...",
  allShows: "All shows",
  allTypes: "All types",
  clear: "Clear",
  dockTitle: "Docked forms",
  dockSub: "The same widget, sized for a podcast page and for a rail.",
  dockInline: "Podcast page · inline",
  dockStrip: "Rail · strip",
  prompt: "Vote to see results",
  voted: "Your vote is in",
  decided: "Decided",
} as const;
