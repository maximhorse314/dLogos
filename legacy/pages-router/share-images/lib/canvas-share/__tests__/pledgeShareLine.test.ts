import { pledgeShareLine } from "../draw-default";
import type { CanvasShareData } from "../../../../../lib/canvas-share/types";

/**
 * The pledge line on the nomination's generated OG card (P6a U6).
 *
 * An OG image is the least recoverable money surface in the product: it is
 * scraped, cached by third parties, and read by people who cannot ask a follow-up
 * question. So the line's guards are asserted rather than trusted, and the
 * composition is decided away from the canvas so it can be pinned without one
 * (the same split `backerCardLines` uses).
 */

const base: CanvasShareData = {
  guestName: "Ada Lovelace",
  podcastName: "The Analytical Engine",
  voteCount: 42,
};

describe("pledgeShareLine", () => {
  it("states the total with its backer count, in the discovery vocabulary", () => {
    expect(pledgeShareLine({ ...base, pledgeTotalCents: 350000, pledgeBackerCount: 4 })).toBe(
      "Pledged $3,500 from 4 backers"
    );
  });

  it("singularises one backer", () => {
    expect(pledgeShareLine({ ...base, pledgeTotalCents: 1000, pledgeBackerCount: 1 })).toBe(
      "Pledged $10 from 1 backer"
    );
  });

  // THE WHOLE-PHASE STATE. No caller supplies these figures on a card today, and
  // no pledge exists, so the card must be byte-identical to the one it ships now.
  it("is null when the figures are absent, so the card is unchanged", () => {
    expect(pledgeShareLine(base)).toBeNull();
  });

  it("is null at a zero total", () => {
    expect(pledgeShareLine({ ...base, pledgeTotalCents: 0, pledgeBackerCount: 0 })).toBeNull();
  });

  // D7: an amount without its count reads as one whale, so neither renders.
  it("is null when there is money but no countable backer", () => {
    expect(pledgeShareLine({ ...base, pledgeTotalCents: 350000 })).toBeNull();
    expect(pledgeShareLine({ ...base, pledgeTotalCents: 350000, pledgeBackerCount: 0 })).toBeNull();
  });

  it("is null for a count with no amount", () => {
    expect(pledgeShareLine({ ...base, pledgeBackerCount: 4 })).toBeNull();
  });

  it("is null for a negative or non-finite figure rather than printing it", () => {
    expect(pledgeShareLine({ ...base, pledgeTotalCents: -1, pledgeBackerCount: 2 })).toBeNull();
    expect(
      pledgeShareLine({ ...base, pledgeTotalCents: Number.NaN, pledgeBackerCount: 2 })
    ).toBeNull();
  });

  // The breakdown never reaches an image (D7). Asserted on the rendered string,
  // because the type could grow a field before anybody notices the line did too.
  it("states the total only, never a breakdown or a beneficiary", () => {
    const line = pledgeShareLine({ ...base, pledgeTotalCents: 350000, pledgeBackerCount: 4 }) ?? "";
    expect(line).not.toMatch(/fee|earmark|charit|donat/i);
    expect(line).not.toContain("%");
  });
});
