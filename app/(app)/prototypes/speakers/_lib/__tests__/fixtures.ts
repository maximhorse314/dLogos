import type { MockLayerInput, ResearchDossierInput } from "../schema";

/** Minimal valid dossiers for unit tests. Not real people; never imported by the page. */

const show = (n: number) => ({ name: `Show ${n}`, artworkUrl: `https://example.com/art/${n}.jpg` });
const src = (n: number) => ({ url: `https://example.com/source/${n}`, publisher: `Publisher ${n}` });
const KINDS = ["news", "paper", "book", "podcast", "talk"] as const;

export function makeResearch(): ResearchDossierInput {
  return {
    key: "hassabis",
    researchedAt: "2026-10-06",
    identity: {
      name: "Ada Example",
      firstName: "Ada",
      role: "Founder of an example lab. Example award, 2025.",
      domains: ["Research"],
      portraitUrl: "https://example.com/portrait.jpg",
      sameAs: ["https://example.com/ada"],
      awards: [],
      xHandle: "ada",
      dlogosSlug: { prod: "ada-prod", staging: "ada-staging" },
    },
    appearances: Array.from({ length: 6 }, (_, i) => ({
      id: `ep-${i}`,
      show: show(i),
      title: `Episode ${i}`,
      date: `2026-0${9 - i}-01`,
      durationSec: 3600 + i * 60,
      url: `https://example.com/ep/${i}`,
      youtubeId: i % 2 === 0 ? `abcdefghij${i}` : null,
      takeaways: ["First point.", "Second point.", "Third point."],
      moments: i < 4 ? [{ atSec: 120 + i, label: `Moment ${i}`, quote: i === 0 ? "A short quote from the speaker." : null }] : [],
      source: src(i),
    })),
    clips: Array.from({ length: 3 }, (_, i) => ({
      id: `clip-${i}`,
      title: `Clip ${i}`,
      youtubeId: `klmnopqrst${i}`,
      showName: `Show ${i}`,
      date: "2026-09-01",
      durationSec: 90,
      startSec: 0,
      source: src(20 + i),
    })),
    briefing: {
      synthesis: ["One.", "Two.", "Three."],
      items: Array.from({ length: 12 }, (_, i) => ({
        id: `b-${i}`,
        kind: KINDS[i % 5],
        title: `Item ${i}`,
        summary: "A summary.",
        whyItMatters: "Why it matters.",
        date: `2026-09-${String(10 + i).padStart(2, "0")}`,
        publisher: `Outlet ${i % 3}`,
        url: `https://example.com/b/${i}`,
      })),
    },
    causes: [0, 1].map((i) => ({
      id: `cause-${i}`,
      name: `Cause ${i}`,
      org: { name: `Org ${i}`, url: `https://example.org/${i}`, logoUrl: null, everyOrgSlug: null },
      why: { context: "Why it matters to Ada.", quote: null, source: src(40 + i) },
      giving: [{ label: "Documented support", amountUsd: 1000, year: 2025, source: src(50 + i) }],
      initiatives: [],
    })),
  };
}

export function makeMock(): MockLayerInput {
  return {
    fanCount: 300,
    requested: [500, 400, 300, 200, 100].map((votes, i) => ({
      id: `s${i}`,
      show: show(i),
      votes,
      weekly: [10, 10, 10, 10, 10, 10, 10, 10],
      backerIds: ["f0"],
    })),
    topics: Array.from({ length: 6 }, (_, i) => ({
      id: `q${i}`,
      kind: i % 2 === 0 ? ("question" as const) : ("theme" as const),
      text: `Topic ${i}`,
      upvotes: 100 - i,
      showId: i < 5 ? `s${i}` : null,
    })),
    campaigns: [
      { id: "c0", causeIndex: 0, showId: "s0", pledgedUsd: 400, goalUsd: 1000, backers: 12 },
      { id: "c1", causeIndex: 1, showId: "s1", pledgedUsd: 300, goalUsd: 600, backers: 9 },
    ],
    fans: Array.from({ length: 9 }, (_, i) => ({
      id: `f${i}`,
      name: `Fan ${i}`,
      votes: 1 + (i % 5),
      recruited: 90 - i * 10,
      questions: i === 2 ? 9 : 1,
      pledgedUsd: i === 3 ? 500 : 10 * i,
      firstBackedAt: `2026-0${1 + (i % 8)}-1${i}`,
    })),
    live: Array.from({ length: 12 }, (_, i) => {
      const kind = (["vote", "pledge", "question", "share"] as const)[i % 4];
      return {
        id: `e${i}`,
        kind,
        fanId: `f${i % 9}`,
        showId: kind === "vote" || kind === "pledge" ? "s0" : null,
        amountUsd: kind === "pledge" ? 50 : null,
        text: kind === "question" ? "A question?" : null,
        minutesAgo: i * 7,
      };
    }),
    clipShares: [60, 50, 40, 30, 20, 10],
  };
}
