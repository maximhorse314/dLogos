/**
 * The three pledge templates (`draw-pledge-card.ts`), pinned where they can be
 * pinned without a canvas: which inputs each may draw, what each says, that the
 * figure always fits, and that a private backer is never named.
 */
import fs from "fs";
import path from "path";
import { templateFile, templateFileNames } from "./templateFiles";
import { availability } from "../../shared/availability";
import { PLEDGE_CARD_TEMPLATES, pledgeCardKind, type NominationPledgeCardData } from "../../shared/types";
import { PLEDGE_FIGURE_EYEBROW, pledgeCardStrings, pledgeCauseLead, pledgeToCause } from "../../pledge/pledgeCopy";
import { fitSingleLine, type Measure } from "../../shared/layout";
import { segmentsText } from "../../shared/copy";
import { pledgeCardFromOpts } from "../../shared/fromGenerateOpts";
import { paletteFor } from "../../shared/palette";
import { toneColor } from "../../shared/draw-shared";

const pair = { guest: { name: "Michael Saylor", imageUrl: null }, podcast: { name: "The Joe Rogan Experience", imageUrl: null } };
const amf = { name: "Against Malaria Foundation", logoUrl: null };
const sarah = { name: "Sarah K.", imageUrl: null };
const full: NominationPledgeCardData = { ...pair, amountCents: 2500, backer: sarah, beneficiary: amf };

describe("which inputs each template may draw", () => {
  it("all three draw a named backer with the figure and a cause", () => {
    for (const template of PLEDGE_CARD_TEMPLATES) {
      expect(availability(pledgeCardKind(template), full)).toEqual({ available: true });
    }
  });

  it("the cause card needs a cause; the other two do not", () => {
    const noCause = { ...full, beneficiary: null };
    expect(availability("nomination-pledge-cause", noCause).available).toBe(false);
    expect(availability("nomination-pledge-figure", noCause).available).toBe(true);
    expect(availability("nomination-pledge-pair", noCause).available).toBe(true);
  });

  it("the figure and the pair need the amount; the cause card draws without it", () => {
    const hidden = { ...full, amountCents: null };
    expect(availability("nomination-pledge-cause", hidden).available).toBe(true);
    expect(availability("nomination-pledge-figure", hidden).available).toBe(false);
    expect(availability("nomination-pledge-pair", hidden).available).toBe(false);
  });

  it("a zero is not a pledge", () => {
    for (const template of ["figure", "pair"] as const) {
      expect(availability(pledgeCardKind(template), { ...full, amountCents: 0 }).available).toBe(false);
    }
  });

  it("a private backer withholds nothing: the cards draw without a name", () => {
    for (const template of PLEDGE_CARD_TEMPLATES) {
      expect(availability(pledgeCardKind(template), { ...full, backer: null }).available).toBe(true);
    }
  });
});

describe("what the cause card says", () => {
  it("names a backer and the figure when both are held", () => {
    expect(segmentsText(pledgeCauseLead({ backer: sarah, amountCents: 2500 }))).toBe("Sarah K. pledged $25");
  });

  it("drops the figure when it is hidden, and keeps the name", () => {
    expect(segmentsText(pledgeCauseLead({ backer: sarah, amountCents: null }))).toBe("Sarah K. pledged");
  });

  it("never names a private backer, and never invents a stand-in", () => {
    for (const amountCents of [2500, null]) {
      const text = segmentsText(pledgeCauseLead({ backer: null, amountCents }));
      expect(text).not.toMatch(/sarah/i);
      expect(text).not.toMatch(/anonymous|a fan|someone|a backer/i);
      expect(text.startsWith("Pledged")).toBe(true);
    }
    expect(segmentsText(pledgeCauseLead({ backer: null, amountCents: 2500 }))).toBe("Pledged $25");
    expect(segmentsText(pledgeCauseLead({ backer: null, amountCents: null }))).toBe("Pledged");
  });

  it("sets the figure in the money tone and the cause in the cause tone", () => {
    const lead = pledgeCauseLead({ backer: sarah, amountCents: 2500 });
    expect(lead[lead.length - 1]).toEqual({ text: "$25", tone: "money" });
    expect(pledgeToCause(amf)).toEqual([
      { text: "to ", tone: "ink" },
      { text: "Against Malaria Foundation", tone: "cause" },
    ]);
    const p = paletteFor("light");
    expect(toneColor(p, "money")).toBe(p.nameInk);
    expect(toneColor(p, "cause")).toBe(p.causeInk);
  });

  it("formats cents the way every pledging surface does", () => {
    expect(segmentsText(pledgeCauseLead({ backer: null, amountCents: 950 }))).toBe("Pledged $9.50");
    expect(segmentsText(pledgeCauseLead({ backer: null, amountCents: 99999900 }))).toBe("Pledged $999,999");
  });

  it("the figure card's eyebrow is the backer's own voice", () => {
    expect(PLEDGE_FIGURE_EYEBROW).toBe("I PLEDGED");
  });
});

/**
 * THE FIGURE FITS AT ANY VALUE. A pledge runs from $5 to $999,999 (six digits
 * and a comma), and the figure card paints the amount through `fitSingleLine`,
 * which steps the size down until the measured line sits inside the band. The
 * measure here is a per-character stand-in; the property under test is the
 * stepping, not Author's metrics.
 */
describe("fitSingleLine keeps the figure inside the band", () => {
  // Author Bold digits run about 0.62em wide; a stand-in that is deliberately WIDER.
  const perChar: Measure = (text, font) => text.length * font.size * 0.66;
  const BAND_W = 956;

  it("$5 takes the full size", () => {
    expect(fitSingleLine("$5", perChar, { maxWidth: BAND_W, maxSize: 224, minSize: 72, weight: 700 })).toBe(224);
  });

  it("$999,999 steps down until it fits, and is then inside the band", () => {
    const size = fitSingleLine("$999,999", perChar, { maxWidth: BAND_W, maxSize: 224, minSize: 72, weight: 700 });
    expect(size).toBeLessThan(224);
    expect(size).toBeGreaterThanOrEqual(72);
    expect(perChar("$999,999", { size, weight: 700 })).toBeLessThanOrEqual(BAND_W);
    // And the next step up would not have fit: the size is the largest, not merely a fitting one.
    expect(perChar("$999,999", { size: size + 2, weight: 700 })).toBeGreaterThan(BAND_W);
  });

  it("returns the floor rather than a size that overflows when nothing fits", () => {
    expect(fitSingleLine("$999,999,999", perChar, { maxWidth: 100, maxSize: 224, minSize: 72, weight: 700 })).toBe(72);
  });
});

describe("the draw never squeezes the figure", () => {
  // RESTATED (2026-10 pledge designs): the figure is fitted through the
  // redesign's `fitNumeral` (measured with its own tracking, stepped down to a
  // floor) and painted with that size, never with a maxWidth on fillText.
  it("fits both figures with fitNumeral and passes no maxWidth to a text draw", () => {
    const src = fs.readFileSync(templateFile("draw-pledge-card.ts"), "utf-8");
    expect(src.match(/fitNumeral\(ctx, figure,/g) ?? []).toHaveLength(2);
    expect(src).not.toMatch(/fillText\([^)]*,[^)]*,[^)]*,[^)]*\)/);
  });
});

describe("the deck's builder", () => {
  it("builds the kind the template names, and keeps a private backer private", () => {
    const item = pledgeCardFromOpts(
      { guestName: "Demis Hassabis", podcastName: "Dwarkesh Podcast", amountCents: 2500, backer: null, beneficiary: amf },
      "figure",
    );
    expect(item.kind).toBe("nomination-pledge-figure");
    expect((item.data as NominationPledgeCardData).backer).toBeNull();
  });

  it("treats a non-positive amount as hidden", () => {
    const item = pledgeCardFromOpts(
      { guestName: "Demis Hassabis", podcastName: "Dwarkesh Podcast", amountCents: 0, backer: sarah, beneficiary: null },
      "cause",
    );
    expect((item.data as NominationPledgeCardData).amountCents).toBeNull();
  });
});

describe("the register strings", () => {
  it("enumerates every shape of the lead, for the copy net", () => {
    const labels = pledgeCardStrings().map(([label]) => label);
    expect(labels).toEqual(
      expect.arrayContaining([
        "pledgeCard.figureEyebrow",
        "pledgeCard.pairEyebrow",
        "pledgeCard.lead.namedWithAmount",
        "pledgeCard.lead.named",
        "pledgeCard.lead.privateWithAmount",
        "pledgeCard.lead.private",
        "pledgeCard.toCause",
        "pledgeCard.caption",
      ]),
    );
    for (const [, text] of pledgeCardStrings()) {
      expect(text).not.toMatch(/[!—]/);
      expect(text).not.toMatch(/\braise[ds]?\b/i);
    }
  });
});
