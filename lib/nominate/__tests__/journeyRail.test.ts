/**
 * VOTE · PLEDGE · SHAPE · RALLY (2026-10-07, C1).
 *
 * The journey offers a pledge between the vote and Shape, on the nominate, quick and
 * voted entries, when the server says the pair can carry one (`pledge: true`). Pledge and
 * Pay now sit before Comment in STEPS, and every rail must still be a subsequence of it.
 * After a pledge the fan lands on `backingComment` (Shape attaching words to the vote the
 * pledge wrote), which the rail draws as its one Shape pip.
 */
import { STEPS, entryStepFor, isStepSubsequence, railFor, railStepFor, type FlowEntry } from "../logic";

const JOURNEY = ["nominate", "quick", "voted"] as const;

describe.each(JOURNEY)("the %s entry", (kind) => {
  it("charts Vote, Pledge, Shape, Rally when the pair offers a pledge", () => {
    expect(railFor({ kind, pledge: true } as FlowEntry)).toEqual(["vote", "pledge", "comment", "rally"]);
  });

  it("charts Vote, Shape, Rally when it does not", () => {
    expect(railFor({ kind } as FlowEntry)).toEqual(["vote", "comment", "rally"]);
    expect(railFor({ kind, pledge: false } as FlowEntry)).toEqual(["vote", "comment", "rally"]);
  });
});

it("orders STEPS with the pledge family ahead of Comment", () => {
  expect(STEPS).toEqual(["vote", "pledge", "pay", "comment", "boost", "boostPay", "backingComment", "rally", "done"]);
});

it("keeps every entry's rail a subsequence of STEPS", () => {
  const entries: FlowEntry[] = [
    { kind: "nominate" },
    { kind: "nominate", pledge: true },
    { kind: "quick" },
    { kind: "quick", pledge: true },
    { kind: "voted", pledge: false },
    { kind: "voted", pledge: true },
    { kind: "voice" },
    { kind: "rally" },
    { kind: "pledge" },
    { kind: "boost" },
  ];
  for (const entry of entries) expect(isStepSubsequence(railFor(entry))).toBe(true);
});

it("opens a locked journey entry on Pledge when it offers one, else on Shape", () => {
  expect(entryStepFor({ kind: "quick", pledge: true })).toBe("pledge");
  expect(entryStepFor({ kind: "voted", pledge: true })).toBe("pledge");
  expect(entryStepFor({ kind: "quick" })).toBe("comment");
  expect(entryStepFor({ kind: "voted", pledge: false })).toBe("comment");
  // The full journey still opens on the picker.
  expect(entryStepFor({ kind: "nominate", pledge: true })).toBe("vote");
});

describe("railStepFor", () => {
  it("draws the post-pledge Shape step on the Shape pip when the rail charts comment", () => {
    expect(railStepFor("backingComment", ["vote", "pledge", "comment", "rally"])).toBe("comment");
  });

  it("keeps backingComment its own pip on a takeover rail", () => {
    expect(railStepFor("backingComment", railFor({ kind: "pledge" }))).toBe("backingComment");
    expect(railStepFor("backingComment")).toBe("backingComment");
  });

  it("still folds the payment screens onto their money step", () => {
    expect(railStepFor("pay")).toBe("pledge");
    expect(railStepFor("boostPay")).toBe("boost");
  });
});
