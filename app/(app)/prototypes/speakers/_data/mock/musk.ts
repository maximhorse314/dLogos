import type { MockLayerInput } from "../../_lib/schema";
import { SHOWS } from "./shows";

/**
 * MOCK dLogos activity for Elon Musk (Ankit's ruling, 2026-10-06): invented votes, fans,
 * topics, campaigns and live events, on real shows with real artwork. Covered by the page's
 * Prototype mark. Totals are derived in _lib/derive.ts; _lib/integrity.ts asserts the rest.
 */
export const muskMock: MockLayerInput = {
  fanCount: 18640,
  requested: [
    { id: "jre", show: SHOWS.jre, votes: 9820, weekly: [310, 360, 420, 470, 540, 610, 690, 780], backerIds: ["f1", "f4", "f2"] },
    { id: "lex", show: SHOWS.lex, votes: 6415, weekly: [220, 240, 260, 300, 330, 350, 390, 420], backerIds: ["f3", "f5"] },
    { id: "dwarkesh", show: SHOWS.dwarkesh, votes: 4980, weekly: [140, 170, 210, 260, 310, 380, 460, 540], backerIds: ["f2", "f6", "f9"] },
    { id: "theo", show: SHOWS.theo, votes: 3110, weekly: [180, 170, 160, 150, 140, 130, 120, 110], backerIds: ["f7"] },
    { id: "tucker", show: SHOWS.tucker, votes: 2260, weekly: [90, 95, 100, 110, 105, 120, 130, 140], backerIds: ["f8", "f10"] },
    { id: "shawn-ryan", show: SHOWS["shawn-ryan"], votes: 1875, weekly: [60, 70, 75, 80, 90, 95, 105, 115], backerIds: ["f4"] },
    { id: "senra", show: SHOWS.senra, votes: 1240, weekly: [30, 40, 55, 60, 70, 85, 95, 110], backerIds: ["f1", "f9"] },
    { id: "nikhil", show: SHOWS.nikhil, votes: 860, weekly: [25, 30, 30, 35, 40, 45, 50, 55], backerIds: ["f6"] },
  ],
  topics: [
    { id: "q1", kind: "question", text: "What would make you call Starship a success at Mars?", upvotes: 1284, showId: "lex" },
    { id: "q2", kind: "question", text: "What did running DOGE teach you about how government spends?", upvotes: 1106, showId: "tucker" },
    { id: "q3", kind: "question", text: "Which bottleneck limits Optimus more: hands, power or software?", upvotes: 942, showId: "dwarkesh" },
    { id: "q4", kind: "theme", text: "How the first people on Mars should be chosen", upvotes: 811, showId: "jre" },
    { id: "q5", kind: "question", text: "When does Full Self-Driving stop needing a driver in the seat?", upvotes: 702, showId: "jre" },
    { id: "q6", kind: "theme", text: "Free speech rules for an internet written by AI", upvotes: 655, showId: "theo" },
    { id: "q7", kind: "theme", text: "Founder lessons from running six companies at once", upvotes: 518, showId: "senra" },
    { id: "q8", kind: "question", text: "Which engineering decision would you undo if you could?", upvotes: 433, showId: "nikhil" },
  ],
  campaigns: [
    { id: "c1", causeIndex: 0, showId: "jre", pledgedUsd: 186400, goalUsd: 250000, backers: 2184 },
    { id: "c2", causeIndex: 0, showId: "lex", pledgedUsd: 94200, goalUsd: 150000, backers: 1062 },
    { id: "c3", causeIndex: 1, showId: "dwarkesh", pledgedUsd: 78600, goalUsd: 100000, backers: 840 },
    { id: "c4", causeIndex: 1, showId: "tucker", pledgedUsd: 53400, goalUsd: 120000, backers: 615 },
  ],
  fans: [
    { id: "f1", name: "Maya Okafor", votes: 8, recruited: 2140, questions: 6, pledgedUsd: 500, firstBackedAt: "2025-11-14" },
    { id: "f2", name: "Daniel Reyes", votes: 6, recruited: 1610, questions: 4, pledgedUsd: 2500, firstBackedAt: "2026-01-08" },
    { id: "f3", name: "Hannah Weiss", votes: 7, recruited: 1205, questions: 11, pledgedUsd: 0, firstBackedAt: "2025-12-02" },
    { id: "f4", name: "Kwame Mensah", votes: 5, recruited: 960, questions: 3, pledgedUsd: 1200, firstBackedAt: "2025-09-21" },
    { id: "f5", name: "Lena Fischer", votes: 8, recruited: 740, questions: 2, pledgedUsd: 250, firstBackedAt: "2026-02-17" },
    { id: "f6", name: "Arjun Mehta", votes: 4, recruited: 610, questions: 5, pledgedUsd: 750, firstBackedAt: "2026-03-30" },
    { id: "f7", name: "Sofia Marchetti", votes: 6, recruited: 455, questions: 1, pledgedUsd: 100, firstBackedAt: "2026-04-12" },
    { id: "f8", name: "Ethan Brooks", votes: 3, recruited: 380, questions: 2, pledgedUsd: 0, firstBackedAt: "2026-05-09" },
    { id: "f9", name: "Yuki Tanaka", votes: 5, recruited: 260, questions: 0, pledgedUsd: 300, firstBackedAt: "2026-06-26" },
    { id: "f10", name: "Noah Abrams", votes: 2, recruited: 190, questions: 1, pledgedUsd: 50, firstBackedAt: "2026-08-03" },
  ],
  live: [
    { id: "e1", kind: "vote", fanId: "f9", showId: "jre", amountUsd: null, text: null, minutesAgo: 0 },
    { id: "e2", kind: "pledge", fanId: "f4", showId: "lex", amountUsd: 250, text: null, minutesAgo: 1 },
    { id: "e3", kind: "question", fanId: "f3", showId: "dwarkesh", amountUsd: null, text: "Which part of Optimus is hardest to manufacture at scale?", minutesAgo: 3 },
    { id: "e4", kind: "vote", fanId: "f6", showId: "dwarkesh", amountUsd: null, text: null, minutesAgo: 4 },
    { id: "e5", kind: "share", fanId: "f1", showId: null, amountUsd: null, text: null, minutesAgo: 6 },
    { id: "e6", kind: "vote", fanId: "f10", showId: "tucker", amountUsd: null, text: null, minutesAgo: 9 },
    { id: "e7", kind: "follow", fanId: "f8", showId: null, amountUsd: null, text: null, minutesAgo: 12 },
    { id: "e8", kind: "pledge", fanId: "f2", showId: "jre", amountUsd: 1000, text: null, minutesAgo: 15 },
    { id: "e9", kind: "vote", fanId: "f5", showId: "lex", amountUsd: null, text: null, minutesAgo: 19 },
    { id: "e10", kind: "question", fanId: "f7", showId: "jre", amountUsd: null, text: "How do you decide which company gets your week?", minutesAgo: 24 },
    { id: "e11", kind: "vote", fanId: "f3", showId: "senra", amountUsd: null, text: null, minutesAgo: 31 },
    { id: "e12", kind: "share", fanId: "f2", showId: null, amountUsd: null, text: null, minutesAgo: 38 },
    { id: "e13", kind: "vote", fanId: "f1", showId: "theo", amountUsd: null, text: null, minutesAgo: 47 },
    { id: "e14", kind: "pledge", fanId: "f6", showId: "dwarkesh", amountUsd: 100, text: null, minutesAgo: 56 },
    { id: "e15", kind: "vote", fanId: "f4", showId: "shawn-ryan", amountUsd: null, text: null, minutesAgo: 68 },
    { id: "e16", kind: "follow", fanId: "f9", showId: null, amountUsd: null, text: null, minutesAgo: 83 },
  ],
  clipShares: [48210, 31480, 22960, 15310, 9840, 6120],
};
