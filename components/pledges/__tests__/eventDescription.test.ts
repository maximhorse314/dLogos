import {
  HISTORICAL_EVENT_DESCRIPTION_KEYS,
  renderPledgeEventDescription,
} from "@/components/pledges/eventDescription";

/**
 * R8's other half. `podcast_pledge_events.description` is rendered verbatim to a backer on the
 * pledges dashboard timeline, and the pre-P4 expiry sweeper wrote an em dash into it
 * (`20260409000001`:62), so the rows already in the table are a live d7 violation on a fan-facing
 * surface. The table is append-only, so history cannot be edited: Track A stopped the writer and
 * this map fixes what is already written.
 */
const HISTORICAL_EM_DASH_DESCRIPTION =
  "Later charge expired — episode did not ship within the conditional window.";

describe("renderPledgeEventDescription (R8)", () => {
  it("rewrites the exact historical sentence the old sweeper wrote", () => {
    const rendered = renderPledgeEventDescription(HISTORICAL_EM_DASH_DESCRIPTION);

    expect(rendered).not.toMatch(/—/);
    expect(rendered).toBe(
      "Later charge expired. The episode did not ship within the conditional window."
    );
  });

  /**
   * THE MAP'S KEY MUST BE THE STRING THE DATABASE HOLDS, byte for byte. A key with a hyphen where
   * the row has an em dash would match nothing and the guard would pass while the dashboard kept
   * rendering the violation, which is the failure mode a keyed map has and a character sweep does
   * not.
   */
  it("keys on a string that actually contains the em dash", () => {
    expect(HISTORICAL_EVENT_DESCRIPTION_KEYS).toContain(HISTORICAL_EM_DASH_DESCRIPTION);
    expect(HISTORICAL_EM_DASH_DESCRIPTION).toMatch(/—/);
  });

  /** No replacement may reintroduce what it was written to remove. */
  it("maps every mapped sentence to one with no em dash", () => {
    for (const key of HISTORICAL_EVENT_DESCRIPTION_KEYS) {
      expect(renderPledgeEventDescription(key)).not.toMatch(/—/);
    }
  });

  /**
   * P5-R11. "Pledge contract created." is the writer's vocabulary, not the backer's, and unlike the
   * em-dash row above it is STILL BEING WRITTEN by `lib/pledging/service.ts` -- so this map is what a
   * fan reads on every new pledge, not only on old ones.
   */
  it("renames the contract-created event to the word a backer used", () => {
    expect(HISTORICAL_EVENT_DESCRIPTION_KEYS).toContain("Pledge contract created.");
    expect(renderPledgeEventDescription("Pledge contract created.")).toBe("Pledge created.");
  });

  it("never renders the word contract for a mapped event", () => {
    for (const key of HISTORICAL_EVENT_DESCRIPTION_KEYS) {
      expect(renderPledgeEventDescription(key)).not.toMatch(/contract/i);
    }
  });

  /**
   * TOTAL AND ORDER-PRESERVING. This sits on the render path of EVERY event, so anything unmapped
   * has to come back untouched: these strings are a written record, and a map that reworded rows it
   * was not built for would silently edit history rather than fix one sentence.
   */
  it("returns anything unmapped untouched", () => {
    for (const other of [
      "Backer affirmed the pledge terms.",
      "Backer renewed the pledge window.",
      "Later charge expired. The episode did not ship within the conditional window.",
    ]) {
      expect(renderPledgeEventDescription(other)).toBe(other);
    }
  });

  it("renders an empty string for a missing description rather than the word null", () => {
    for (const empty of [null, undefined, ""]) {
      expect(renderPledgeEventDescription(empty)).toBe("");
    }
  });
});
