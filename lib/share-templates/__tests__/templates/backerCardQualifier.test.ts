import { backerCardLines, backerCardStrings } from "../../boost/draw-backer-card";

/**
 * THE PLEDGE CARD CARRIES NO CHARGE QUALIFIER (founder ruling, 2026-08-19).
 *
 * It used to. D5 put `PLEDGE_CHARGE_CONDITION_QUALIFIER` under the amount on a
 * pledge card, on the argument that a share card is read by strangers who might
 * otherwise conclude money had changed hands. The ruling removed it: the card
 * shows the amount and the backer's name, and nothing else.
 *
 * These tests were INVERTED rather than deleted, and that is the point of them.
 * The old suite pinned the qualifier's PRESENCE, so simply deleting it would
 * have left nothing standing between a future reader and putting the line back
 * (it is one `drawText` call, and the old docblock argued for it persuasively).
 * Pinning the ABSENCE on both families is what makes the ruling survive.
 *
 * Two assertions per case, deliberately:
 *   * no `qualifierLine` field at all -- the shape no longer has one, so a
 *     re-add has to change the type as well as the draw;
 *   * no rendered line matching /charged only if/i -- keyed on the PHRASE, not
 *     on the constant's current value, so the guard still holds after the copy
 *     agent's "confirmed" -> "published" sweep changes what that constant says.
 */

const base = {
  guestName: "Demis Hassabis",
  podcastName: "Dwarkesh Podcast",
  backerName: "Jane D.",
};

/** Every string a rendered card can put on the canvas. */
function renderedLines(lines: ReturnType<typeof backerCardLines>): string[] {
  return [lines.headline, lines.amountLine, lines.backerLine, lines.cta].filter(
    (line): line is string => typeof line === "string"
  );
}

const QUALIFIER_PHRASE = /charged only if/i;

describe("the backer card carries no charge qualifier", () => {
  it.each([
    ["pledge", "$25"],
    ["boost", "$15"],
  ] as const)("renders none on a %s card that names an amount", (kind, amountLabel) => {
    const lines = backerCardLines({ ...base, kind, amountLabel });
    expect(lines).not.toHaveProperty("qualifierLine");
    expect(lines.claimsAmount).toBe(true);
    for (const line of renderedLines(lines)) {
      expect(line).not.toMatch(QUALIFIER_PHRASE);
    }
  });

  it.each(["pledge", "boost"] as const)(
    "renders none on a %s card that names no amount",
    (kind) => {
      const lines = backerCardLines({ ...base, kind, amountLabel: null });
      expect(lines).not.toHaveProperty("qualifierLine");
      expect(lines.claimsAmount).toBe(false);
      for (const line of renderedLines(lines)) {
        expect(line).not.toMatch(QUALIFIER_PHRASE);
      }
    }
  );

  // The amount gate itself is unchanged and still load-bearing: a label that
  // trims to nothing is not a label, so neither the figure nor a claim about
  // one may render from it.
  it("treats a whitespace-only amount as no amount", () => {
    const lines = backerCardLines({ ...base, kind: "pledge", amountLabel: "   " });
    expect(lines.amountLine).toBeNull();
    expect(lines.claimsAmount).toBe(false);
  });

  // A caller cannot smuggle the line back in through the data either — the
  // function builds every line itself and ignores anything else it is handed.
  it("cannot be supplied by a caller", () => {
    const lines = backerCardLines({
      ...base,
      kind: "pledge",
      amountLabel: "$25",
      ...({ qualifierLine: "Charged only if published." } as Record<string, unknown>),
    } as never);
    expect(lines).not.toHaveProperty("qualifierLine");
    for (const line of renderedLines(lines)) {
      expect(line).not.toMatch(QUALIFIER_PHRASE);
    }
  });

  // The register enumeration is what the copy suite reads. A qualifier that
  // reappeared there would be a qualifier on the card.
  it("is absent from the card's own register enumeration", () => {
    for (const [, text] of backerCardStrings()) {
      expect(text).not.toMatch(QUALIFIER_PHRASE);
    }
  });
});
