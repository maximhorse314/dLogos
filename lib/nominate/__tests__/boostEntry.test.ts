import type { Show, Speaker } from "../data";
import {
  STEPS,
  canBoostFor,
  entryStepFor,
  isStepSubsequence,
  railFor,
  railStepFor,
  resolveEntry,
} from "../logic";
import { rallyCopyFor } from "../pledgeLogic";
import {
  BOOST_TAKEOVER_COPY,
  boostAmountPresets,
  boostAmountState,
  boostBoardLine,
  boostTakeoverStrings,
} from "../boostLogic";
import { isValidBoostAmountCents } from "@/lib/boost/constants";

/**
 * The boost takeover's contract (t123), pinned the way the pledge entry's is:
 * where it opens, what it charts, when it degrades, and what the rally step is
 * allowed to claim after it.
 */

const speaker = (over: Partial<Speaker> = {}): Speaker => ({
  key: "michael-saylor",
  slug: "michael-saylor",
  handle: "saylor",
  name: "Michael Saylor",
  shortName: "Michael",
  imageUrl: "",
  openCount: 1,
  totalVotes: 333,
  profileId: "prof-1",
  ...over,
});

const show = (over: Partial<Show> = {}): Show =>
  ({
    id: "pod-1",
    slug: "jre",
    name: "JRE",
    imageUrl: "",
    totals: null,
    ...over,
  }) as Show;

describe("boost entry: the step machine", () => {
  it("opens on Boost and charts Boost → Rally, with the pay screen folded onto Boost", () => {
    expect(entryStepFor({ kind: "boost" })).toBe("boost");
    /* Comment joined the rail in the 2026-08-19 founder revision: the boost
       takeover writes its vote bare, so the fan is asked why once the money
       lands. `boostPay` still folds onto Boost. */
    expect(railFor({ kind: "boost" })).toEqual(["boost", "backingComment", "rally"]);
    expect(railStepFor("boostPay")).toBe("boost");
  });

  it("keeps every rail a subsequence of STEPS, boost's included", () => {
    expect(STEPS).toContain("boost");
    expect(STEPS).toContain("boostPay");
    for (const entry of [
      { kind: "boost" as const },
      { kind: "pledge" as const },
      { kind: "quick" as const },
      { kind: "voice" as const },
      { kind: "voted" as const, pledge: true },
      { kind: "nominate" as const },
    ]) {
      expect(isStepSubsequence(railFor(entry))).toBe(true);
    }
    // And boostPay sits after boost, so a fan on checkout indexes forward, never back.
    expect(STEPS.indexOf("boostPay")).toBe(STEPS.indexOf("boost") + 1);
  });

  it("never charts pledge on a boost rail, nor boost on a pledge rail", () => {
    expect(railFor({ kind: "boost" })).not.toContain("pledge");
    expect(railFor({ kind: "pledge" })).not.toContain("boost");
  });
});

describe("boost entry: resolveEntry", () => {
  it("honours a boost entry with a boostable pair", () => {
    expect(resolveEntry({ kind: "boost" }, speaker(), show())).toEqual({ kind: "boost" });
  });

  it("degrades to the journey without a pair", () => {
    expect(resolveEntry({ kind: "boost" }, null, show())).toEqual({ kind: "nominate" });
    expect(resolveEntry({ kind: "boost" }, speaker(), null)).toEqual({ kind: "nominate" });
  });

  it("degrades a pair the server cannot key a boost row on (no podcast id, or a web pick)", () => {
    expect(resolveEntry({ kind: "boost" }, speaker(), show({ id: "" }))).toEqual({ kind: "nominate" });
    expect(
      resolveEntry({ kind: "boost" }, speaker({ profileId: null, handle: null, slug: null, key: "web:x" }), show())
    ).toEqual({ kind: "nominate" });
  });

  it("does NOT consult the pledging flag: boost has no hostname gate", () => {
    expect(resolveEntry({ kind: "boost" }, speaker(), show(), false)).toEqual({ kind: "boost" });
  });

  it("canBoostFor accepts an X-less nominee by profile id, and a handle-only one", () => {
    expect(canBoostFor(speaker({ handle: null }), show())).toBe(true);
    expect(canBoostFor(speaker({ profileId: null }), show())).toBe(true);
    expect(canBoostFor(speaker({ profileId: null, handle: null }), show())).toBe(false);
  });
});

describe("boost entry: what the rally step may claim", () => {
  it("claims a boost only from a positive committed amount on the after-boost variant", () => {
    const yes = rallyCopyFor("after-boost", null, { amountCents: 2500 });
    expect(yes.claimsBoost).toBe(true);
    expect(yes.claimsPledge).toBe(false);
    expect(yes.lead).toContain("$25");

    expect(rallyCopyFor("after-boost", null, { amountCents: 0 }).claimsBoost).toBe(false);
    expect(rallyCopyFor("after-boost", null, null).claimsBoost).toBe(false);
  });

  it("cannot be tricked by a boost prop on another variant", () => {
    expect(rallyCopyFor("after-vote", null, { amountCents: 2500 }).claimsBoost).toBe(false);
    expect(rallyCopyFor("share", null, { amountCents: 2500 }).claimsBoost).toBe(false);
    expect(rallyCopyFor("after-pledge", null, { amountCents: 2500 }).claimsBoost).toBe(false);
  });

  it("keeps the pledge decision unchanged", () => {
    const p = rallyCopyFor("after-pledge", { amountCents: 2500 });
    expect(p.claimsPledge).toBe(true);
    expect(p.claimsBoost).toBe(false);
  });
});

describe("boost entry: amounts", () => {
  it("offers only presets the shared ladder carries", () => {
    for (const cents of boostAmountPresets()) {
      expect(isValidBoostAmountCents(cents)).toBe(true);
    }
    expect(boostAmountPresets()).toContain(1_000);
  });

  it("refuses empty, out-of-range and fractional-dollar amounts with a reason", () => {
    expect(boostAmountState(null).reason).toBe("empty");
    expect(boostAmountState(50).reason).toBe("below-min");
    expect(boostAmountState(200_000).reason).toBe("above-max");
    expect(boostAmountState(1_250).reason).toBe("not-whole");
    expect(boostAmountState(400)).toMatchObject({ valid: true, reason: "ok" });
  });

  it("estimates reach only for a valid amount", () => {
    expect(boostAmountState(500).reachPeople).toBeGreaterThan(0);
    expect(boostAmountState(50).reachPeople).toBe(0);
  });

  it("states the board only once the read has answered", () => {
    expect(boostBoardLine(null)).toBeNull();
    expect(boostBoardLine({ totalAmountCents: 0, boostCount: 0 })).toBeNull();
    expect(boostBoardLine({ totalAmountCents: 2500, boostCount: 1 })).toContain("1 booster");
    expect(boostBoardLine({ totalAmountCents: 7500, boostCount: 3 })).toContain("3 boosters");
  });
});

describe("boost entry: copy", () => {
  it("names the act as charged today, never as conditional", () => {
    expect(BOOST_TAKEOVER_COPY.chargedToday).toMatch(/charged today/i);
    for (const [, text] of boostTakeoverStrings()) {
      expect(text).not.toMatch(/if the episode/i);
      expect(text).not.toMatch(/confirmed/i);
    }
  });

  it("hands every string to the register net", () => {
    const keys = boostTakeoverStrings().map(([k]) => k);
    for (const key of Object.keys(BOOST_TAKEOVER_COPY)) {
      expect(keys).toContain(`boostTakeover.${key}`);
    }
  });
});
