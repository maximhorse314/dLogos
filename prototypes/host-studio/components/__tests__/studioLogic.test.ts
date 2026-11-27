import {
  deltaDirection, deriveJourneyStage, fanScore, fansToCsv, formatUsd,
  JOURNEY_STAGES, milestoneProgress, moveSection, rankFans, renderTemplate,
  sortEpisodesForDisplay,
} from "../studioLogic";
import type { JourneySignals } from "../studioLogic";
import type { EpisodeRow, FanRow, Milestone, PageSection } from "../types";

const fan = (over: Partial<FanRow>): FanRow => ({
  id: "f1", name: "Maya Reyes", handle: "@maya", email: "maya@example.com",
  imageUrl: null, votes: 0, topics: 0, comments: 0, shares: 0, referrals: 0,
  boostsCents: 0, pledgesCents: 0, firstSeen: "Mar 2026", timeline: [], ...over,
});

describe("fanScore", () => {
  it("weights each column as documented", () => {
    expect(fanScore(fan({ votes: 2 }))).toBe(20);
    expect(fanScore(fan({ topics: 1, comments: 2 }))).toBe(25);
    expect(fanScore(fan({ shares: 1, referrals: 1 }))).toBe(33);
    expect(fanScore(fan({ boostsCents: 2500, pledgesCents: 10000 }))).toBe(125);
  });
});

describe("rankFans", () => {
  it("sorts by score desc and tie-breaks by id so equal fans never reshuffle", () => {
    const a = fan({ id: "a", votes: 1 });
    const b = fan({ id: "b", votes: 1 });
    const c = fan({ id: "c", votes: 5 });
    expect(rankFans([b, c, a]).map((f) => f.id)).toEqual(["c", "a", "b"]);
  });
  it("does not mutate its input", () => {
    const input = [fan({ id: "a" }), fan({ id: "b", votes: 9 })];
    const before = input.map((f) => f.id);
    rankFans(input);
    expect(input.map((f) => f.id)).toEqual(before);
  });
});

describe("fansToCsv", () => {
  it("emits the exact header and quotes fields containing commas", () => {
    const rows = fansToCsv([fan({ name: "Reyes, Maya \"M\"", votes: 3, boostsCents: 1650 })]).split("\n");
    expect(rows[0]).toBe("name,handle,email,votes,topics,comments,shares,referrals,boosts_usd,pledges_usd,score");
    expect(rows[1]).toContain("\"Reyes, Maya \"\"M\"\"\"");
    expect(rows[1]).toContain("16.50");
  });
  it("masks anonymous rows", () => {
    const csv = fansToCsv([fan({ isAnonymous: true, name: "SHOULD NOT APPEAR", email: "no@example.com" })]);
    expect(csv).toContain("Anonymous supporter");
    expect(csv).not.toContain("SHOULD NOT APPEAR");
    expect(csv).not.toContain("no@example.com");
  });
});

describe("milestoneProgress", () => {
  const ladder: Milestone[] = [
    { id: "m1", thresholdCents: 100000, reward: "a" },
    { id: "m2", thresholdCents: 500000, reward: "b" },
  ];
  it("below the first rung: no current, pct measured from zero", () => {
    const p = milestoneProgress(50000, ladder);
    expect(p.current).toBeNull();
    expect(p.next?.id).toBe("m1");
    expect(p.pctToNext).toBe(50);
  });
  it("between rungs: pct measured within the span, not from zero", () => {
    const p = milestoneProgress(300000, ladder);
    expect(p.current?.id).toBe("m1");
    expect(p.next?.id).toBe("m2");
    expect(p.pctToNext).toBe(50); // (300k-100k)/(500k-100k)
  });
  it("past the ladder: complete", () => {
    const p = milestoneProgress(600000, ladder);
    expect(p.current?.id).toBe("m2");
    expect(p.next).toBeNull();
    expect(p.pctToNext).toBe(100);
  });
  it("empty ladder", () => {
    expect(milestoneProgress(100, [])).toEqual({ current: null, next: null, pctToNext: 0 });
  });
});

describe("renderTemplate", () => {
  it("replaces known tokens and leaves unknown tokens literal", () => {
    expect(renderTemplate("Hi {{guest}} from {{podcast}} {{nope}}", { guest: "Ada", podcast: "The Show" }))
      .toBe("Hi Ada from The Show {{nope}}");
  });
});

describe("moveSection", () => {
  const secs: PageSection[] = [
    { id: "a", label: "A", visible: true },
    { id: "b", label: "B", visible: true },
    { id: "c", label: "C", visible: false },
  ];
  it("moves a section and returns a new array", () => {
    const out = moveSection(secs, "b", -1);
    expect(out.map((s) => s.id)).toEqual(["b", "a", "c"]);
    expect(secs.map((s) => s.id)).toEqual(["a", "b", "c"]);
  });
  it("no-ops at the bounds", () => {
    expect(moveSection(secs, "a", -1).map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(moveSection(secs, "c", 1).map((s) => s.id)).toEqual(["a", "b", "c"]);
  });
});

describe("format + delta", () => {
  it("formatUsd pads cents only when needed", () => {
    expect(formatUsd(125000)).toBe("$1,250");
    expect(formatUsd(1250)).toBe("$12.50");
  });
  it("deltaDirection", () => {
    expect(deltaDirection(3)).toBe("up");
    expect(deltaDirection(-1)).toBe("down");
    expect(deltaDirection(0)).toBe("flat");
  });
});

describe("deriveJourneyStage", () => {
  const signals = (over: Partial<JourneySignals> = {}): JourneySignals => ({
    pageCustomized: false, hasContactedGuest: false, hasAppearedGuest: false,
    releasedCents: 0, ...over,
  });

  it("starts at joined when nothing has happened yet", () => {
    expect(deriveJourneyStage(signals())).toBe("joined");
  });

  it("advances one node per signal", () => {
    expect(deriveJourneyStage(signals({ pageCustomized: true }))).toBe("page_live");
    expect(deriveJourneyStage(signals({ pageCustomized: true, hasContactedGuest: true }))).toBe("first_campaign");
    expect(deriveJourneyStage(signals({ pageCustomized: true, hasContactedGuest: true, hasAppearedGuest: true })))
      .toBe("first_episode");
    expect(deriveJourneyStage(signals({ releasedCents: 1 }))).toBe("impact_released");
  });

  it("reports the FURTHEST node reached, not the first gap", () => {
    // A show can release impact without ever ticking the page-setup box; the
    // band must not stall on an earlier node just because it was skipped.
    expect(deriveJourneyStage(signals({ pageCustomized: false, hasAppearedGuest: true }))).toBe("first_episode");
    expect(deriveJourneyStage(signals({ releasedCents: 264000 }))).toBe("impact_released");
  });

  it("prefers impact_released when BOTH it and first_episode are true", () => {
    // The seeded show is exactly this case: Pollan appeared AND money was
    // released. Without this the two branches can be reordered undetected.
    expect(deriveJourneyStage(signals({ hasAppearedGuest: true, releasedCents: 264000 })))
      .toBe("impact_released");
    expect(deriveJourneyStage(signals({
      pageCustomized: true, hasContactedGuest: true, hasAppearedGuest: true, releasedCents: 264000,
    }))).toBe("impact_released");
  });

  it("treats zero and negative released amounts as no impact yet", () => {
    expect(deriveJourneyStage(signals({ releasedCents: 0, hasAppearedGuest: true }))).toBe("first_episode");
    expect(deriveJourneyStage(signals({ releasedCents: -5, hasAppearedGuest: true }))).toBe("first_episode");
  });

  it("orders JOURNEY_STAGES so the derived stage's index is its position", () => {
    expect(JOURNEY_STAGES).toEqual([
      "joined", "page_live", "first_campaign", "first_episode", "impact_released",
    ]);
    expect(JOURNEY_STAGES.indexOf(deriveJourneyStage(signals({ pageCustomized: true })))).toBe(1);
  });
});

describe("sortEpisodesForDisplay", () => {
  const ep = (id: string) => ({ id }) as unknown as EpisodeRow;
  const list = [ep("a"), ep("b"), ep("c")];

  it("leaves order untouched when nothing is pinned", () => {
    expect(sortEpisodesForDisplay(list, null).map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("moves the pinned episode to position 1 and keeps the rest in order", () => {
    expect(sortEpisodesForDisplay(list, "c").map((e) => e.id)).toEqual(["c", "a", "b"]);
    expect(sortEpisodesForDisplay(list, "b").map((e) => e.id)).toEqual(["b", "a", "c"]);
  });

  it("is a no-op for an unknown id rather than dropping rows", () => {
    expect(sortEpisodesForDisplay(list, "zzz").map((e) => e.id)).toEqual(["a", "b", "c"]);
  });

  it("does not mutate its input", () => {
    const input = [ep("a"), ep("b")];
    sortEpisodesForDisplay(input, "b");
    expect(input.map((e) => e.id)).toEqual(["a", "b"]);
  });

  it("never duplicates or loses a row", () => {
    const out = sortEpisodesForDisplay(list, "b");
    expect(out).toHaveLength(list.length);
    expect(new Set(out.map((e) => e.id)).size).toBe(list.length);
  });
});
