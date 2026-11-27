import type { MockLayerInput } from "../../_lib/schema";
import { SHOWS } from "./shows";

/**
 * MOCK dLogos activity for Zohran Mamdani (Ankit's ruling, 2026-10-06): invented votes, fans,
 * topics, campaigns and live events, on real shows with real artwork. Covered by the page's
 * Prototype mark. Totals are derived in _lib/derive.ts; _lib/integrity.ts asserts the rest.
 */
export const mamdaniMock: MockLayerInput = {
  fanCount: 6020,
  requested: [
    { id: "jre", show: SHOWS.jre, votes: 3350, weekly: [120, 140, 150, 170, 180, 200, 220, 250], backerIds: ["f1", "f3", "f5"] },
    { id: "pod-save", show: SHOWS["pod-save"], votes: 2410, weekly: [110, 115, 120, 125, 130, 130, 135, 140], backerIds: ["f2", "f6"] },
    { id: "theo", show: SHOWS.theo, votes: 1690, weekly: [40, 50, 65, 80, 95, 110, 130, 150], backerIds: ["f4"] },
    { id: "majority-report", show: SHOWS["majority-report"], votes: 1120, weekly: [60, 60, 58, 56, 55, 54, 52, 50], backerIds: ["f7"] },
    { id: "odd-lots", show: SHOWS["odd-lots"], votes: 760, weekly: [20, 25, 30, 35, 40, 45, 55, 60], backerIds: ["f8", "f1"] },
    { id: "tucker", show: SHOWS.tucker, votes: 505, weekly: [15, 18, 20, 22, 25, 28, 30, 35], backerIds: ["f9"] },
    { id: "sachs", show: SHOWS.sachs, votes: 290, weekly: [8, 9, 10, 10, 12, 12, 14, 15], backerIds: ["f10"] },
  ],
  topics: [
    { id: "q1", kind: "question", text: "How will the rent freeze be paid for over four years?", upvotes: 1206, showId: "odd-lots" },
    { id: "q2", kind: "question", text: "What would you say to voters who did not back you?", upvotes: 1050, showId: "jre" },
    { id: "q3", kind: "question", text: "What would fare-free buses cost the city at full scale?", upvotes: 984, showId: "majority-report" },
    { id: "q4", kind: "theme", text: "City-owned grocery stores and food prices", upvotes: 873, showId: "pod-save" },
    { id: "q5", kind: "question", text: "How do you work with Washington when you disagree?", upvotes: 690, showId: "tucker" },
    { id: "q6", kind: "theme", text: "Housing supply versus rent regulation", upvotes: 562, showId: "sachs" },
    { id: "q7", kind: "theme", text: "Running a campaign on small donors", upvotes: 433, showId: "theo" },
    { id: "q8", kind: "question", text: "Which promise is hardest to keep in year one?", upvotes: 377, showId: null },
  ],
  campaigns: [
    { id: "c1", causeIndex: 0, showId: "odd-lots", pledgedUsd: 48900, goalUsd: 75000, backers: 1320 },
    { id: "c2", causeIndex: 0, showId: "pod-save", pledgedUsd: 37250, goalUsd: 60000, backers: 1012 },
    { id: "c3", causeIndex: 1, showId: "jre", pledgedUsd: 29600, goalUsd: 50000, backers: 780 },
    { id: "c4", causeIndex: 1, showId: "majority-report", pledgedUsd: 15700, goalUsd: 30000, backers: 446 },
  ],
  fans: [
    { id: "f1", name: "Rafael Costa", votes: 6, recruited: 1260, questions: 5, pledgedUsd: 300, firstBackedAt: "2025-11-05" },
    { id: "f2", name: "Ava Lindqvist", votes: 7, recruited: 980, questions: 3, pledgedUsd: 1000, firstBackedAt: "2025-11-29" },
    { id: "f3", name: "Kofi Asante", votes: 4, recruited: 760, questions: 8, pledgedUsd: 50, firstBackedAt: "2025-10-22" },
    { id: "f4", name: "Isabel Navarro", votes: 5, recruited: 620, questions: 2, pledgedUsd: 200, firstBackedAt: "2026-01-14" },
    { id: "f5", name: "Jonah Feld", votes: 3, recruited: 470, questions: 4, pledgedUsd: 0, firstBackedAt: "2026-02-26" },
    { id: "f6", name: "Mei Lin", votes: 6, recruited: 390, questions: 1, pledgedUsd: 150, firstBackedAt: "2026-03-19" },
    { id: "f7", name: "Samira Bakr", votes: 2, recruited: 300, questions: 3, pledgedUsd: 75, firstBackedAt: "2026-04-30" },
    { id: "f8", name: "Leo Greenberg", votes: 4, recruited: 210, questions: 2, pledgedUsd: 0, firstBackedAt: "2026-06-03" },
    { id: "f9", name: "Fatima Noor", votes: 3, recruited: 160, questions: 1, pledgedUsd: 25, firstBackedAt: "2026-07-15" },
    { id: "f10", name: "Diego Alvarez", votes: 1, recruited: 90, questions: 0, pledgedUsd: 10, firstBackedAt: "2026-09-12" },
  ],
  live: [
    { id: "e1", kind: "vote", fanId: "f6", showId: "pod-save", amountUsd: null, text: null, minutesAgo: 1 },
    { id: "e2", kind: "question", fanId: "f3", showId: "jre", amountUsd: null, text: "How will you measure whether rents actually fell?", minutesAgo: 3 },
    { id: "e3", kind: "vote", fanId: "f10", showId: "sachs", amountUsd: null, text: null, minutesAgo: 5 },
    { id: "e4", kind: "pledge", fanId: "f2", showId: "odd-lots", amountUsd: 250, text: null, minutesAgo: 8 },
    { id: "e5", kind: "share", fanId: "f5", showId: null, amountUsd: null, text: null, minutesAgo: 10 },
    { id: "e6", kind: "vote", fanId: "f4", showId: "theo", amountUsd: null, text: null, minutesAgo: 13 },
    { id: "e7", kind: "follow", fanId: "f9", showId: null, amountUsd: null, text: null, minutesAgo: 17 },
    { id: "e8", kind: "vote", fanId: "f1", showId: "jre", amountUsd: null, text: null, minutesAgo: 20 },
    { id: "e9", kind: "pledge", fanId: "f7", showId: "pod-save", amountUsd: 75, text: null, minutesAgo: 25 },
    { id: "e10", kind: "vote", fanId: "f8", showId: "odd-lots", amountUsd: null, text: null, minutesAgo: 30 },
    { id: "e11", kind: "question", fanId: "f5", showId: "theo", amountUsd: null, text: "What would you change about how the subway is funded?", minutesAgo: 36 },
    { id: "e12", kind: "vote", fanId: "f2", showId: "majority-report", amountUsd: null, text: null, minutesAgo: 43 },
    { id: "e13", kind: "share", fanId: "f1", showId: null, amountUsd: null, text: null, minutesAgo: 51 },
    { id: "e14", kind: "vote", fanId: "f9", showId: "tucker", amountUsd: null, text: null, minutesAgo: 58 },
    { id: "e15", kind: "pledge", fanId: "f4", showId: "jre", amountUsd: 200, text: null, minutesAgo: 70 },
    { id: "e16", kind: "follow", fanId: "f6", showId: null, amountUsd: null, text: null, minutesAgo: 86 },
  ],
  clipShares: [21460, 16120, 11380, 7940, 5230, 2870],
};
