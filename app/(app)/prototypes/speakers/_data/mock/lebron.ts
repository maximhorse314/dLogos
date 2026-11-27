import type { MockLayerInput } from "../../_lib/schema";
import { SHOWS } from "./shows";

/**
 * MOCK dLogos activity for LeBron James (Ankit's ruling, 2026-10-06): invented votes, fans,
 * topics, campaigns and live events, on real shows with real artwork. Covered by the page's
 * Prototype mark. Totals are derived in _lib/derive.ts; _lib/integrity.ts asserts the rest.
 */
export const lebronMock: MockLayerInput = {
  fanCount: 9870,
  requested: [
    { id: "jre", show: SHOWS.jre, votes: 5240, weekly: [180, 200, 230, 260, 300, 340, 390, 450], backerIds: ["f1", "f3", "f5"] },
    { id: "mel-robbins", show: SHOWS["mel-robbins"], votes: 3910, weekly: [150, 165, 180, 200, 215, 230, 250, 270], backerIds: ["f2", "f6"] },
    { id: "modern-wisdom", show: SHOWS["modern-wisdom"], votes: 2120, weekly: [70, 80, 85, 95, 100, 110, 120, 130], backerIds: ["f7"] },
    { id: "pardon-my-take", show: SHOWS["pardon-my-take"], votes: 1480, weekly: [90, 85, 80, 75, 70, 65, 60, 55], backerIds: ["f9"] },
    { id: "roommates", show: SHOWS.roommates, votes: 990, weekly: [25, 30, 40, 50, 60, 75, 90, 110], backerIds: ["f4", "f10"] },
    { id: "theo", show: SHOWS.theo, votes: 640, weekly: [30, 30, 28, 30, 32, 30, 34, 36], backerIds: ["f8"] },
    { id: "within-reason", show: SHOWS["within-reason"], votes: 380, weekly: [10, 12, 14, 15, 18, 20, 22, 25], backerIds: ["f6"] },
  ],
  topics: [
    { id: "q1", kind: "question", text: "What did the I Promise School teach you about public schools?", upvotes: 1402, showId: "mel-robbins" },
    { id: "q2", kind: "theme", text: "Longevity: what two decades in the NBA asked of your body", upvotes: 1120, showId: "modern-wisdom" },
    { id: "q3", kind: "question", text: "How do you decide when a career is finished?", upvotes: 964, showId: "jre" },
    { id: "q4", kind: "question", text: "What would you tell a 17-year-old about the spotlight?", upvotes: 742, showId: "roommates" },
    { id: "q5", kind: "theme", text: "Building a media company from a barbershop set", upvotes: 610, showId: "pardon-my-take" },
    { id: "q6", kind: "question", text: "Which teammate changed how you think about leadership?", upvotes: 520, showId: "theo" },
    { id: "q7", kind: "theme", text: "Athletes and voting rights", upvotes: 488, showId: "within-reason" },
    { id: "q8", kind: "theme", text: "Ownership in sports, from players to franchises", upvotes: 395, showId: null },
  ],
  campaigns: [
    { id: "c1", causeIndex: 0, showId: "jre", pledgedUsd: 102600, goalUsd: 150000, backers: 1240 },
    { id: "c2", causeIndex: 0, showId: "mel-robbins", pledgedUsd: 61300, goalUsd: 100000, backers: 802 },
    { id: "c3", causeIndex: 1, showId: "modern-wisdom", pledgedUsd: 43800, goalUsd: 75000, backers: 590 },
    { id: "c4", causeIndex: 1, showId: "roommates", pledgedUsd: 31200, goalUsd: 50000, backers: 455 },
  ],
  fans: [
    { id: "f1", name: "Jordan Ellis", votes: 7, recruited: 1480, questions: 4, pledgedUsd: 600, firstBackedAt: "2025-10-18" },
    { id: "f2", name: "Mia Thompson", votes: 6, recruited: 1120, questions: 7, pledgedUsd: 250, firstBackedAt: "2025-12-27" },
    { id: "f3", name: "Andre Coleman", votes: 7, recruited: 920, questions: 2, pledgedUsd: 2000, firstBackedAt: "2025-11-09" },
    { id: "f4", name: "Priya Shah", votes: 3, recruited: 760, questions: 3, pledgedUsd: 150, firstBackedAt: "2026-02-13" },
    { id: "f5", name: "Tyler Grant", votes: 5, recruited: 610, questions: 1, pledgedUsd: 0, firstBackedAt: "2026-03-08" },
    { id: "f6", name: "Keisha Moore", votes: 4, recruited: 455, questions: 5, pledgedUsd: 400, firstBackedAt: "2026-04-01" },
    { id: "f7", name: "Marcus Hale", votes: 6, recruited: 380, questions: 2, pledgedUsd: 100, firstBackedAt: "2026-05-21" },
    { id: "f8", name: "Ana Lucia Torres", votes: 2, recruited: 290, questions: 1, pledgedUsd: 0, firstBackedAt: "2026-06-17" },
    { id: "f9", name: "Ben Carter", votes: 3, recruited: 210, questions: 0, pledgedUsd: 50, firstBackedAt: "2026-07-11" },
    { id: "f10", name: "Destiny Walker", votes: 2, recruited: 140, questions: 1, pledgedUsd: 25, firstBackedAt: "2026-09-02" },
  ],
  live: [
    { id: "e1", kind: "vote", fanId: "f5", showId: "jre", amountUsd: null, text: null, minutesAgo: 0 },
    { id: "e2", kind: "pledge", fanId: "f3", showId: "mel-robbins", amountUsd: 500, text: null, minutesAgo: 2 },
    { id: "e3", kind: "vote", fanId: "f9", showId: "pardon-my-take", amountUsd: null, text: null, minutesAgo: 4 },
    { id: "e4", kind: "question", fanId: "f2", showId: "jre", amountUsd: null, text: "What did the I Promise School get right that others missed?", minutesAgo: 7 },
    { id: "e5", kind: "share", fanId: "f1", showId: null, amountUsd: null, text: null, minutesAgo: 9 },
    { id: "e6", kind: "vote", fanId: "f7", showId: "modern-wisdom", amountUsd: null, text: null, minutesAgo: 12 },
    { id: "e7", kind: "follow", fanId: "f10", showId: null, amountUsd: null, text: null, minutesAgo: 16 },
    { id: "e8", kind: "vote", fanId: "f4", showId: "roommates", amountUsd: null, text: null, minutesAgo: 21 },
    { id: "e9", kind: "pledge", fanId: "f6", showId: "jre", amountUsd: 250, text: null, minutesAgo: 26 },
    { id: "e10", kind: "vote", fanId: "f8", showId: "theo", amountUsd: null, text: null, minutesAgo: 32 },
    { id: "e11", kind: "question", fanId: "f6", showId: "mel-robbins", amountUsd: null, text: "How do you protect your recovery time in season?", minutesAgo: 38 },
    { id: "e12", kind: "vote", fanId: "f2", showId: "within-reason", amountUsd: null, text: null, minutesAgo: 45 },
    { id: "e13", kind: "share", fanId: "f3", showId: null, amountUsd: null, text: null, minutesAgo: 52 },
    { id: "e14", kind: "vote", fanId: "f1", showId: "mel-robbins", amountUsd: null, text: null, minutesAgo: 64 },
    { id: "e15", kind: "pledge", fanId: "f7", showId: "modern-wisdom", amountUsd: 100, text: null, minutesAgo: 79 },
    { id: "e16", kind: "follow", fanId: "f4", showId: null, amountUsd: null, text: null, minutesAgo: 95 },
  ],
  clipShares: [26740, 19830, 12450, 8920, 5610, 3380],
};
