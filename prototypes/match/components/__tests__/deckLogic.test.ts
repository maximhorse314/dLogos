import {
  DECK_CAPACITY,
  buildDeck,
  formatCount,
  formatUsd,
  nextDeepenStep,
  sparklinePoints,
  tallyDecisions,
} from "../deckLogic";
import type { MatchDecision, MatchItem } from "../types";

function item(id: string, kind: MatchItem["kind"]): MatchItem {
  return {
    id,
    kind,
    speaker: { id: `s-${id}`, name: `Speaker ${id}`, tags: [] },
    show: { id: `p-${id}`, name: `Show ${id}`, host: "Host", slug: `show-${id}` },
    status: kind === "fresh" ? "new" : "open",
    votes: 0,
    votesToday: 0,
    pledgedUsd: 0,
    momentum: [0, 1],
    reason: "",
    friends: [],
  };
}

const live = (n: number) => Array.from({ length: n }, (_, i) => item(`l${i}`, "live"));
const fresh = (n: number) => Array.from({ length: n }, (_, i) => item(`f${i}`, "fresh"));

function decision(action: MatchDecision["action"], pledgedUsd = 0): MatchDecision {
  return { itemId: `x-${action}-${pledgedUsd}`, action, pledgedUsd, commented: false, rallied: false };
}

describe("buildDeck", () => {
  it("punctuates every two live rooms with a fresh pairing", () => {
    const deck = buildDeck(live(6), fresh(3));
    expect(deck.map((d) => d.kind)).toEqual([
      "live",
      "live",
      "fresh",
      "live",
      "live",
      "fresh",
      "live",
      "live",
      "fresh",
    ]);
  });

  it("keeps placing whichever list still has cards once the other runs dry", () => {
    const deck = buildDeck(live(5), fresh(1));
    expect(deck.map((d) => d.kind)).toEqual(["live", "live", "fresh", "live", "live", "live"]);
  });

  it("caps the deck so a large catalogue can't blow past the run", () => {
    expect(buildDeck(live(40), fresh(40))).toHaveLength(DECK_CAPACITY);
  });

  it("terminates on empty input rather than spinning", () => {
    expect(buildDeck([], [])).toEqual([]);
  });
});

describe("tallyDecisions", () => {
  it("counts all-in alongside votes and sums pledges", () => {
    const tally = tallyDecisions([
      decision("vote"),
      decision("allIn", 25),
      decision("vote", 5),
      decision("save"),
      decision("skip"),
      decision("skip"),
    ]);
    expect(tally).toEqual({ voted: 3, saved: 1, passed: 2, pledgedUsd: 30 });
  });

  it("starts at zero", () => {
    expect(tallyDecisions([])).toEqual({ voted: 0, saved: 0, passed: 0, pledgedUsd: 0 });
  });
});

describe("nextDeepenStep", () => {
  it("walks comment → pledge → rally then stops", () => {
    expect(nextDeepenStep("comment")).toBe("pledge");
    expect(nextDeepenStep("pledge")).toBe("rally");
    expect(nextDeepenStep("rally")).toBeNull();
  });
});

describe("formatters", () => {
  it("abbreviates counts above a thousand", () => {
    expect(formatCount(7)).toBe("7");
    expect(formatCount(999)).toBe("999");
    expect(formatCount(1183)).toBe("1.2k");
    expect(formatCount(2_400_000)).toBe("2.4M");
  });

  it("drops the decimal on whole thousands of dollars", () => {
    expect(formatUsd(45)).toBe("$45");
    expect(formatUsd(4000)).toBe("$4k");
    expect(formatUsd(4820)).toBe("$4.8k");
  });
});

describe("sparklinePoints", () => {
  it("renders a flat series along the midline instead of dividing by zero", () => {
    expect(sparklinePoints([3, 3, 3], 100, 20)).toBe("0.0,10.0 50.0,10.0 100.0,10.0");
  });

  it("puts the maximum at the top of the box", () => {
    expect(sparklinePoints([0, 10], 100, 20)).toBe("0.0,20.0 100.0,0.0");
  });

  it("needs at least two points", () => {
    expect(sparklinePoints([5], 100, 20)).toBe("");
  });
});
