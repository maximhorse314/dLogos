import type { MockLayerInput } from "../../_lib/schema";
import { SHOWS } from "./shows";

/**
 * MOCK dLogos activity for Demis Hassabis (Ankit's ruling, 2026-10-06): invented votes, fans,
 * topics, campaigns and live events, on real shows with real artwork. Covered by the page's
 * Prototype mark. Totals are derived in _lib/derive.ts; _lib/integrity.ts asserts the rest.
 */
export const hassabisMock: MockLayerInput = {
  fanCount: 4210,
  requested: [
    { id: "dwarkesh", show: SHOWS.dwarkesh, votes: 2180, weekly: [70, 80, 95, 110, 120, 140, 160, 185], backerIds: ["f1", "f3", "f5"] },
    { id: "lex", show: SHOWS.lex, votes: 1640, weekly: [60, 65, 70, 70, 75, 80, 85, 95], backerIds: ["f2", "f7"] },
    { id: "jre", show: SHOWS.jre, votes: 1205, weekly: [40, 45, 55, 60, 70, 80, 95, 110], backerIds: ["f4"] },
    { id: "acquired", show: SHOWS.acquired, votes: 860, weekly: [30, 30, 35, 35, 40, 40, 45, 50], backerIds: ["f1", "f6"] },
    { id: "win-win", show: SHOWS["win-win"], votes: 590, weekly: [20, 22, 25, 25, 28, 30, 30, 35], backerIds: ["f3"] },
    { id: "odd-lots", show: SHOWS["odd-lots"], votes: 410, weekly: [15, 15, 16, 18, 18, 20, 20, 22], backerIds: ["f8"] },
    { id: "beyond-tomorrow", show: SHOWS["beyond-tomorrow"], votes: 265, weekly: [5, 6, 8, 10, 12, 15, 18, 22], backerIds: ["f9"] },
  ],
  topics: [
    { id: "q1", kind: "question", text: "What is the next AlphaFold-scale breakthrough?", upvotes: 812, showId: "dwarkesh" },
    { id: "q2", kind: "question", text: "How will we know when AGI has arrived?", upvotes: 764, showId: "lex" },
    { id: "q3", kind: "theme", text: "Using AI to design medicines from scratch", upvotes: 512, showId: "acquired" },
    { id: "q4", kind: "question", text: "Should frontier labs share safety research with each other?", upvotes: 488, showId: "win-win" },
    { id: "q5", kind: "theme", text: "What games taught DeepMind about general intelligence", upvotes: 455, showId: "jre" },
    { id: "q6", kind: "question", text: "How should Europe compete in frontier AI?", upvotes: 301, showId: "odd-lots" },
    { id: "q7", kind: "theme", text: "Science as the best use of AGI", upvotes: 276, showId: "beyond-tomorrow" },
    { id: "q8", kind: "question", text: "Which scientific field will change most by 2030?", upvotes: 244, showId: null },
  ],
  campaigns: [
    { id: "c1", causeIndex: 0, showId: "dwarkesh", pledgedUsd: 41800, goalUsd: 60000, backers: 512 },
    { id: "c2", causeIndex: 0, showId: "lex", pledgedUsd: 22300, goalUsd: 50000, backers: 268 },
    { id: "c3", causeIndex: 1, showId: "acquired", pledgedUsd: 19700, goalUsd: 40000, backers: 231 },
    { id: "c4", causeIndex: 1, showId: "win-win", pledgedUsd: 12500, goalUsd: 25000, backers: 160 },
  ],
  fans: [
    { id: "f1", name: "Amara Diallo", votes: 7, recruited: 640, questions: 3, pledgedUsd: 400, firstBackedAt: "2025-12-11" },
    { id: "f2", name: "Lucas Moreau", votes: 5, recruited: 455, questions: 2, pledgedUsd: 150, firstBackedAt: "2026-01-20" },
    { id: "f3", name: "Grace Kim", votes: 6, recruited: 390, questions: 9, pledgedUsd: 0, firstBackedAt: "2025-10-30" },
    { id: "f4", name: "Omar Haddad", votes: 4, recruited: 310, questions: 1, pledgedUsd: 1500, firstBackedAt: "2026-02-04" },
    { id: "f5", name: "Elena Petrova", votes: 7, recruited: 260, questions: 5, pledgedUsd: 250, firstBackedAt: "2026-03-15" },
    { id: "f6", name: "Samuel Ortiz", votes: 3, recruited: 205, questions: 2, pledgedUsd: 50, firstBackedAt: "2026-04-22" },
    { id: "f7", name: "Chloe Bennett", votes: 5, recruited: 160, questions: 4, pledgedUsd: 0, firstBackedAt: "2026-05-18" },
    { id: "f8", name: "Ibrahim Saleh", votes: 2, recruited: 120, questions: 1, pledgedUsd: 300, firstBackedAt: "2026-06-09" },
    { id: "f9", name: "Nadia Rahman", votes: 4, recruited: 85, questions: 0, pledgedUsd: 100, firstBackedAt: "2026-07-27" },
    { id: "f10", name: "Felix Wagner", votes: 2, recruited: 60, questions: 2, pledgedUsd: 0, firstBackedAt: "2026-08-30" },
  ],
  live: [
    { id: "e1", kind: "vote", fanId: "f10", showId: "dwarkesh", amountUsd: null, text: null, minutesAgo: 1 },
    { id: "e2", kind: "question", fanId: "f3", showId: "lex", amountUsd: null, text: "What would convince you that AGI is close?", minutesAgo: 2 },
    { id: "e3", kind: "vote", fanId: "f6", showId: "jre", amountUsd: null, text: null, minutesAgo: 5 },
    { id: "e4", kind: "pledge", fanId: "f4", showId: "dwarkesh", amountUsd: 500, text: null, minutesAgo: 8 },
    { id: "e5", kind: "share", fanId: "f7", showId: null, amountUsd: null, text: null, minutesAgo: 11 },
    { id: "e6", kind: "vote", fanId: "f2", showId: "acquired", amountUsd: null, text: null, minutesAgo: 14 },
    { id: "e7", kind: "follow", fanId: "f9", showId: null, amountUsd: null, text: null, minutesAgo: 18 },
    { id: "e8", kind: "vote", fanId: "f5", showId: "win-win", amountUsd: null, text: null, minutesAgo: 22 },
    { id: "e9", kind: "question", fanId: "f1", showId: "dwarkesh", amountUsd: null, text: "Which disease will AI help cure first?", minutesAgo: 27 },
    { id: "e10", kind: "pledge", fanId: "f8", showId: "lex", amountUsd: 100, text: null, minutesAgo: 33 },
    { id: "e11", kind: "vote", fanId: "f3", showId: "odd-lots", amountUsd: null, text: null, minutesAgo: 39 },
    { id: "e12", kind: "share", fanId: "f1", showId: null, amountUsd: null, text: null, minutesAgo: 46 },
    { id: "e13", kind: "vote", fanId: "f9", showId: "beyond-tomorrow", amountUsd: null, text: null, minutesAgo: 54 },
    { id: "e14", kind: "pledge", fanId: "f5", showId: "acquired", amountUsd: 250, text: null, minutesAgo: 61 },
    { id: "e15", kind: "vote", fanId: "f4", showId: "lex", amountUsd: null, text: null, minutesAgo: 73 },
    { id: "e16", kind: "follow", fanId: "f6", showId: null, amountUsd: null, text: null, minutesAgo: 90 },
  ],
  clipShares: [9840, 7310, 5120, 3480, 2210, 1405],
};
