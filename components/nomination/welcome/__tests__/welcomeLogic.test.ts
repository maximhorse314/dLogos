import {
  buildWelcome,
  EARLY_UNDER,
  MARQUEE_MIN_CHIPS,
  marqueeLoop,
  welcomeActs,
  welcomeGate,
  welcomeVariantFor,
  type WelcomeGateInput,
  type WelcomeInput,
} from "../welcomeLogic";
import type { V3Activity } from "@/components/podcast/v3/types";

const gate = (over: Partial<WelcomeGateInput> = {}) =>
  welcomeGate({
    query: {},
    hash: "",
    hasVoted: false,
    isAdmin: false,
    seenBefore: false,
    seenThisSession: false,
    pendingFlow: false,
    ...over,
  });

describe("marqueeLoop", () => {
  const chip = (id: string) => ({ id, name: id, avatarUrl: null, verb: "voted", ago: "1d ago", kind: "vote" as const });

  // The strip slides by one copy of the loop; a copy narrower than the modal shows its end.
  it("repeats a short list whole until a copy is long enough to fill the modal", () => {
    const loop = marqueeLoop([chip("a"), chip("b"), chip("c")]);
    expect(loop.length).toBeGreaterThanOrEqual(MARQUEE_MIN_CHIPS);
    expect(loop.map((c) => c.id)).toEqual(["a", "b", "c", "a", "b", "c", "a", "b", "c"]);
  });

  it("leaves a list that already fills the modal alone", () => {
    const chips = Array.from({ length: MARQUEE_MIN_CHIPS + 2 }, (_, i) => chip(`c${i}`));
    expect(marqueeLoop(chips)).toEqual(chips);
  });

  it("gives nothing for no activity", () => {
    expect(marqueeLoop([])).toEqual([]);
  });
});

describe("welcomeGate", () => {
  it("opens on a first visit", () => {
    expect(gate()).toBe("first_visit");
  });
  it("does not reopen for a returning visitor", () => {
    expect(gate({ seenBefore: true })).toBeNull();
  });
  it("opens for every shared-link arrival, once per session", () => {
    expect(gate({ query: { ref: "AB12" }, seenBefore: true })).toBe("ref");
    expect(gate({ query: { utm_source: "x" }, seenBefore: true })).toBe("utm");
    expect(gate({ query: { ref: "AB12" }, seenBefore: true, seenThisSession: true })).toBeNull();
  });
  it("never opens for a voter or an admin", () => {
    expect(gate({ hasVoted: true, query: { ref: "AB12" } })).toBeNull();
    expect(gate({ isAdmin: true })).toBeNull();
  });
  it("steps aside for links that already open something", () => {
    for (const k of ["engage", "f", "from", "auth", "boostpreview", "pledge"]) {
      expect(gate({ query: { [k]: "x" } })).toBeNull();
    }
    expect(gate({ hash: "#pledge" })).toBeNull();
    expect(gate({ pendingFlow: true })).toBeNull();
  });
  it("can be forced for review in either design, even for a voter", () => {
    for (const welcome of ["1", "true", "2", "mascot"]) {
      expect(gate({ query: { welcome }, hasVoted: true, seenBefore: true })).toBe("forced");
    }
    expect(gate({ query: { welcome: "0" }, seenBefore: true })).toBeNull();
  });
});

describe("welcomeVariantFor", () => {
  it("shows half of new visitors each design and remembers the draw", () => {
    expect(welcomeVariantFor({}, null, 0)).toEqual({ variant: "classic", remember: true });
    expect(welcomeVariantFor({}, null, 0.4999)).toEqual({ variant: "classic", remember: true });
    expect(welcomeVariantFor({}, null, 0.5)).toEqual({ variant: "mascot", remember: true });
    expect(welcomeVariantFor({ ref: "AB12" }, null, 0.99)).toEqual({ variant: "mascot", remember: true });
  });
  it("keeps a visitor on the design they drew before", () => {
    expect(welcomeVariantFor({}, "mascot", 0.1)).toEqual({ variant: "mascot", remember: false });
    expect(welcomeVariantFor({}, "classic", 0.9)).toEqual({ variant: "classic", remember: false });
  });
  it("draws again over a stored value it does not recognise", () => {
    expect(welcomeVariantFor({}, "banner", 0.9)).toEqual({ variant: "mascot", remember: true });
  });
  it("forces a design for review without touching the visitor's draw", () => {
    expect(welcomeVariantFor({ welcome: "2" }, "classic", 0.1)).toEqual({ variant: "mascot", remember: false });
    expect(welcomeVariantFor({ welcome: "mascot" }, null, 0.1)).toEqual({ variant: "mascot", remember: false });
    expect(welcomeVariantFor({ welcome: "1" }, "mascot", 0.9)).toEqual({ variant: "classic", remember: false });
    expect(welcomeVariantFor({ welcome: "true" }, null, 0.9)).toEqual({ variant: "classic", remember: false });
  });
});

const NOW = Date.parse("2026-09-28T12:00:00Z");
const act = (id: string, hoursAgo: number, over: Partial<V3Activity> = {}): V3Activity =>
  ({
    id,
    type: "vote",
    actor: { name: `Fan ${id}`, handle: "", avatar: "" },
    createdAt: new Date(NOW - hoursAgo * 3_600_000).toISOString(),
    ...over,
  }) as V3Activity;

const base: WelcomeInput = {
  speakerName: "Demis Hassabis",
  speakerFirstName: "Demis",
  podcastName: "Dwarkesh Podcast",
  voteCount: 40,
  milestone: 45,
  questionsCount: 3,
  topicsCount: 6,
  askAvailable: true,
  activities: [],
  pageViews: 1200,
  inviter: null,
  nowMs: NOW,
};

describe("buildWelcome", () => {
  it("frames an established nomination with its real numbers and nothing above the title", () => {
    const m = buildWelcome(base);
    expect(m.stage).toBe("active");
    expect(m.inviterLine).toBeNull();
    expect(m.stats.map((s) => [s.key, s.value])).toEqual([
      ["votes", 40],
      ["spot", 41],
      ["asked", 9],
    ]);
    expect(m.goalPct).toBe(89);
    expect(m.sub).toBe("40 people have voted to make it happen. Add your vote, shape what gets asked, and bring others in.");
    expect(m.acts[0].title).toBe("Vote for Demis");
  });

  it("keeps an empty nomination an invitation without inventing a number", () => {
    const m = buildWelcome({ ...base, voteCount: 0, questionsCount: 0, topicsCount: 0, pageViews: 0 });
    expect(m.stage).toBe("empty");
    expect(m.inviterLine).toBeNull();
    expect(m.stats.map((s) => [s.key, s.value])).toEqual([["spot", 1]]);
    expect(m.sub).toBe("Your vote starts it. Then ask the question you want Demis asked and bring others in.");
  });

  it("tells an early nomination how far the next goal is", () => {
    const m = buildWelcome({ ...base, voteCount: 4, milestone: 5 });
    expect(m.stage).toBe("early");
    expect(m.sub).toBe("4 people are in. 1 more vote reaches the next goal of 5.");
  });

  it("does not show a count it was not given", () => {
    const m = buildWelcome({ ...base, questionsCount: null, topicsCount: null, pageViews: null });
    expect(m.stats.map((s) => s.key)).toEqual(["votes", "spot"]);
  });

  it("has no goal bar without a goal", () => {
    expect(buildWelcome({ ...base, milestone: 0 }).goalPct).toBe(0);
    expect(buildWelcome({ ...base, voteCount: 1, milestone: 1000 }).goalPct).toBe(3);
  });

  it("names the inviter above the title when there is one", () => {
    expect(buildWelcome({ ...base, inviter: { name: "Maya", avatarUrl: null } }).inviterLine).toBe("Maya invited you");
  });

  it("badges an established nomination Trending and a young one Rising, none before a vote", () => {
    expect(buildWelcome({ ...base, voteCount: 0 }).heat).toBeNull();
    expect(buildWelcome({ ...base, voteCount: 1 }).heat).toBe("rising");
    expect(buildWelcome({ ...base, voteCount: EARLY_UNDER - 1 }).heat).toBe("rising");
    expect(buildWelcome({ ...base, voteCount: EARLY_UNDER }).heat).toBe("trending");
  });

  it("reads the badge from the vote count only, not from how recent the last activity was", () => {
    expect(buildWelcome({ ...base, voteCount: 1049, activities: [act("a", 24 * 10)] }).heat).toBe("trending");
    expect(buildWelcome({ ...base, voteCount: 3, activities: [act("a", 1)] }).heat).toBe("rising");
  });

  it("names its own badge label, so one modal can serve every page", () => {
    const m = buildWelcome(base);
    expect(m.openLabel).toBe("Open nomination");
  });

  it("ignores activity whose date is a display label rather than a timestamp", () => {
    // "Sep 28" parses as a date in 2001, which would read as "25y ago".
    const m = buildWelcome({ ...base, activities: [act("iso", 2), act("label", 0, { createdAt: "Sep 28" })] });
    expect(m.chips.map((c) => c.id)).toEqual(["iso"]);
  });

  it("orders activity newest first and labels boosts", () => {
    const m = buildWelcome({
      ...base,
      activities: [act("old", 50), act("new", 1), act("boost", 5, { type: "pledge", boosted: true })],
    });
    expect(m.chips.map((c) => c.id)).toEqual(["new", "boost", "old"]);
    expect(m.chips[1]).toMatchObject({ kind: "boost", verb: "boosted" });
  });

  it("drops the ask act and the count when Topics & Questions is hidden", () => {
    const m = buildWelcome({ ...base, askAvailable: false });
    expect(m.acts.map((a) => a.id)).toEqual(["vote", "voice", "share"]);
    expect(m.stats.map((s) => s.key)).toEqual(["votes", "spot", "views"]);
  });

  it("states a visit count only when it is worth stating", () => {
    const noAsked = { ...base, questionsCount: null, topicsCount: null };
    expect(buildWelcome({ ...noAsked, pageViews: 3 }).stats.map((s) => s.key)).toEqual(["votes", "spot"]);
    expect(buildWelcome({ ...noAsked, pageViews: 120 }).stats.map((s) => s.key)).toEqual(["votes", "spot", "views"]);
  });
});

describe("welcomeActs", () => {
  it("gives every act one sentence of 6 to 8 words, short enough for one line", () => {
    const acts = welcomeActs("Demis", true);
    expect(acts.map((a) => a.id)).toEqual(["vote", "ask", "voice", "share"]);
    for (const a of acts) {
      const words = a.why.split(/\s+/).filter(Boolean);
      expect(words.length).toBeGreaterThanOrEqual(6);
      expect(words.length).toBeLessThanOrEqual(8);
      // One sentence: a single full stop, at the end.
      expect(a.why.match(/[.!?]/g)).toEqual(["."]);
      expect(a.why.endsWith(".")).toBe(true);
      expect(a.why.length).toBeLessThanOrEqual(35);
    }
  });
});

describe("buildWelcome mascotLine", () => {
  it("says the count and what one more vote makes it", () => {
    expect(buildWelcome(base).mascotLine).toBe("40 people want this one. Make it 41.");
    expect(buildWelcome({ ...base, voteCount: 1 }).mascotLine).toBe("1 person wants this one. Make it 2.");
    expect(buildWelcome({ ...base, voteCount: 1049 }).mascotLine).toBe("1,049 people want this one. Make it 1,050.");
  });

  it("invites the first vote on an empty nomination", () => {
    expect(buildWelcome({ ...base, voteCount: 0 }).mascotLine).toBe("Your vote would be #1. Start this one.");
  });

  it("counts the inviter among the voters", () => {
    const maya = { name: "Maya", avatarUrl: null };
    expect(buildWelcome({ ...base, inviter: maya }).mascotLine).toBe("Maya and 39 others want this one. Make it 41.");
    expect(buildWelcome({ ...base, voteCount: 2, inviter: maya }).mascotLine).toBe("Maya and 1 other want this one. Make it 3.");
    expect(buildWelcome({ ...base, voteCount: 1, inviter: maya }).mascotLine).toBe("Maya wants this one. Make it 2.");
  });

  it("keeps the house register: no exclamation marks, no em dashes", () => {
    const lines = [0, 1, 4, 40, 1049].flatMap((voteCount) => [
      buildWelcome({ ...base, voteCount }).mascotLine,
      buildWelcome({ ...base, voteCount, inviter: { name: "Maya", avatarUrl: null } }).mascotLine,
    ]);
    for (const line of lines) {
      expect(line).not.toMatch(/[!—–]/);
    }
  });
});
