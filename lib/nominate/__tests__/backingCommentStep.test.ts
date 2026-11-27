import {
  STEPS,
  isStepSubsequence,
  railFor,
  railStepFor,
  STEP_LABELS,
  type FlowEntry,
} from "../logic";

/**
 * THE COMMENT STEP BOTH MONEY FLOWS EARN (founder round, 2026-08-19).
 *
 * Both takeovers write their vote BARE — `usePledgeVoteFirst` and
 * `useBoostVoteFirst` post with an empty comment on purpose, so the money step
 * does not grow a second job — which left them as the only journeys in this flow
 * that never ask a fan why. They ask now, after the celebration and before Rally.
 *
 * THE RULE IS "ALWAYS ASK, NEVER DUPLICATE", not "ask only when empty". A fan who
 * already commented is shown their words PRE-FILLED and editable; saving PUTs the
 * edit onto the same signature and skipping writes nothing at all. Those three
 * behaviours belong to `useVoiceCommit` and are pinned in the flow's own suite;
 * what is pinned here is the rail — that both takeovers chart the step, that no
 * journey ever charts two, and that the order still holds.
 */

describe("the rail both takeovers now chart", () => {
  it("puts Shape between Pledge and Rally", () => {
    expect(railFor({ kind: "pledge" })).toEqual(["pledge", "backingComment", "rally"]);
  });

  /* `boostPay` folds onto the Boost entry via `railStepFor`, exactly as `pay`
     folds onto Pledge, so the rail reads Boost -> Shape -> Rally. */
  it("puts Shape between Boost and Rally", () => {
    expect(railFor({ kind: "boost" })).toEqual(["boost", "backingComment", "rally"]);
  });

  /*
   * NEVER TWICE. The voted entry asks before the pledge and attaches to the same
   * signature; a second step afterwards would draw two pips both reading
   * "Shape" and put one question to one fan twice.
   */
  it("never gives a rail that already charts Shape a second one", () => {
    for (const entry of [
      { kind: "voted", pledge: true } as const,
      { kind: "voted", pledge: false } as const,
    ]) {
      const rail = railFor(entry);
      expect(rail).not.toContain("backingComment");
      expect(rail.filter((step) => STEP_LABELS[step] === "Shape")).toHaveLength(1);
    }
  });

  it("leaves rails with no money step alone", () => {
    for (const entry of [
      { kind: "nominate" } as const,
      { kind: "quick" } as const,
      { kind: "voice" } as const,
      { kind: "rally" } as const,
    ]) {
      expect(railFor(entry)).not.toContain("backingComment");
    }
  });

  /*
   * The property NominateFlow's `railIndex` and `reached` comparison both depend
   * on. It is the reason `backingComment` sits AFTER `boostPay` in STEPS rather
   * than after `pay`: the boost rail would otherwise run backwards.
   */
  it("keeps every rail a subsequence of STEPS", () => {
    const entries: FlowEntry[] = [
      { kind: "nominate" },
      { kind: "quick" },
      { kind: "voice" },
      { kind: "rally" },
      { kind: "pledge" },
      { kind: "boost" },
      { kind: "voted", pledge: true },
      { kind: "voted", pledge: false },
    ];
    for (const entry of entries) {
      const rail = railFor(entry);
      expect(isStepSubsequence(rail)).toBe(true);
      for (const step of rail) expect(STEPS).toContain(step);
    }
  });

  // Its own rail entry, unlike `pay`: it IS a stage the fan acts in rather than
  // the inside of one.
  it("is its own rail entry and reads as Shape", () => {
    expect(railStepFor("backingComment")).toBe("backingComment");
    expect(STEP_LABELS.backingComment).toBe("Shape");
  });
});
