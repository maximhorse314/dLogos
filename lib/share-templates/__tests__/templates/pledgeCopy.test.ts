/**
 * THE MONEY COPY IS IMPORTED, NOT RETYPED.
 *
 * The pledging vocabulary was set by counsel and is enforced by a register
 * suite. A share card is read by strangers with no page around it, so a
 * paraphrase here is the least recoverable place to get it wrong. These tests
 * assert IDENTITY with the shipped strings — not that the card's words look
 * right, but that they are literally the section's own — so changing the
 * section changes the card and a card can never drift on its own.
 */

import fs from "fs";
import path from "path";
import { templateFile, templateFileNames } from "./templateFiles";
import { NOMINATION_PLEDGE_SECTION_COPY } from "@/components/nomination/nominationPledgeCopy";
import { RECENT_VOTERS_LABEL, crowdSentence } from "../../shared/copy";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { formatCents } from "@/lib/pledging/shared";
import {
  BENEFICIARY_EYEBROW,
  CTA_PLEDGE,
  FOUNDING_CARD_HEADLINE,
  FOUNDING_CARD_LEAD,
  FOUNDING_HEADLINE,
  PLEDGE_EYEBROW,
  backerCountLabel,
  backerLine,
  backerSplitLine,
  pledgeAmountLabel,
  pledgeGoalRemaining,
  pledgeMilestoneCents,
  pledgeMilestoneGapCents,
  pledgeMilestoneLine,
} from "../../pledge/pledgeCopy";

describe("every fixed string comes from the shipped source", () => {
  it("the eyebrows, the button and the empty headline", () => {
    expect(PLEDGE_EYEBROW).toBe(NOMINATION_PLEDGE_SECTION_COPY.recentPledgeVerb.toUpperCase());
    expect(BENEFICIARY_EYEBROW).toBe(NOMINATION_PLEDGE_SECTION_COPY.beneficiaryEyebrow.toUpperCase());
    expect(CTA_PLEDGE).toBe(NOMINATION_PLEDGE_SECTION_COPY.cta);
    expect(FOUNDING_HEADLINE).toBe(NOMINATION_PLEDGE_SECTION_COPY.emptyHeadline);
  });

  it("the milestone line and the remainder are the section's own functions", () => {
    expect(pledgeMilestoneLine(46500)).toBe(NOMINATION_PLEDGE_SECTION_COPY.nextGoalLine(formatCents(50000)));
    expect(pledgeGoalRemaining(46500)).toBe(NOMINATION_PLEDGE_SECTION_COPY.goalRemaining(formatCents(3500)));
    expect(backerCountLabel(8)).toBe(NOMINATION_PLEDGE_SECTION_COPY.backerCountLabel(8));
  });

  it("money is formatted the way every other pledging surface formats it", () => {
    expect(pledgeAmountLabel(46500)).toBe(formatCents(46500));
    expect(pledgeAmountLabel(950)).toBe("$9.50");
    expect(pledgeAmountLabel(100000)).toBe("$1,000");
  });
});

describe("the ladder is the app's own, never a goal invented for a card", () => {
  it("the milestone is getFOMOMilestone on whole dollars", () => {
    for (const cents of [2500, 46500, 99900, 1234500]) {
      expect(pledgeMilestoneCents(cents)).toBe(getFOMOMilestone(Math.floor(cents / 100)) * 100);
    }
  });

  it("the gap is never zero, so the card never counts down to nothing", () => {
    for (const cents of [100, 2500, 25000, 50000, 100000, 250000]) {
      expect(pledgeMilestoneGapCents(cents)).toBeGreaterThan(0);
    }
  });
});

describe("D7 and the privacy rule", () => {
  it("the total's line always carries the backer count", () => {
    expect(backerLine(8, 1)).toBe("from 8 backers, one private.");
    expect(backerLine(1, 0)).toBe("from 1 backer.");
  });

  it("nobody private means the card says nothing about privacy", () => {
    // "0 private" would invite a reader to wonder who the zero is about.
    expect(backerLine(8, 0)).toBe("from 8 backers.");
    expect(backerLine(8, null)).toBe("from 8 backers.");
    expect(backerSplitLine(8, 0)).toBeNull();
    expect(backerSplitLine(8, null)).toBeNull();
  });

  it("the split states both halves or neither", () => {
    expect(backerSplitLine(8, 1)).toBe("one private, 7 named.");
    expect(backerSplitLine(3, 3)).toBe("3 private, 0 named.");
    // More private than backers is a data fault, not a sentence to render.
    expect(backerSplitLine(2, 5)).toBeNull();
  });
});

describe("the card does not carry the mechanism", () => {
  /**
   * The charge condition, the agency sentence and the non-deductibility
   * sentence live in `lib/pledging/copy.ts` and belong to the PAGE. A share
   * card has room for the amount, the people, the beneficiary and the ask, and
   * a compressed legal obligation is worse than none. The shipped personal
   * backer card made the same call (`backerCardQualifier.test.ts` pins it);
   * this is the same guard for the four new money families.
   */
  it("no drawn string mentions charging, donating, or deductibility", () => {
    const drawn = [
      PLEDGE_EYEBROW,
      BENEFICIARY_EYEBROW,
      CTA_PLEDGE,
      FOUNDING_HEADLINE,
      FOUNDING_CARD_HEADLINE,
      FOUNDING_CARD_LEAD,
      pledgeMilestoneLine(46500),
      pledgeGoalRemaining(46500),
      backerLine(8, 1),
      backerSplitLine(8, 1) ?? "",
      backerCountLabel(8),
      pledgeAmountLabel(46500),
    ].join(" ");
    for (const banned of [/charg/i, /donat/i, /deductib/i, /tax/i, /escrow/i, /\braised\b/i, /we give/i, /published within/i]) {
      expect(drawn).not.toMatch(banned);
    }
  });

  it("the register's own vocabulary survives: pledged, never raised", () => {
    expect(PLEDGE_EYEBROW).toBe("PLEDGED");
    expect(FOUNDING_HEADLINE.toLowerCase()).toContain("pledge");
  });
});

/**
 * NO CARD TURNS VOTES INTO PEOPLE.
 *
 * Lives here beside the other honesty guards because it is the same rule: a
 * figure a card states has to be one the page measured. `votesTotal` is a count
 * of SIGNATURES — one fan can vote for several guests on a show, and across a
 * speaker's shows the same fan appears once per show — so `votesTotal - drawn`
 * is not "how many other people". Nothing computes it, and this is the test
 * that keeps it that way.
 */
describe("votes are never rendered as a headcount", () => {
  it("the crowd sentence names the people it has and counts nothing", () => {
    const said = crowdSentence(["Sarah", "Marcus"], [{ text: "Michael Saylor", tone: "person" }]);
    const text = said.map((s) => s.text).join("");
    expect(text).toBe("Sarah and Marcus voted for Michael Saylor");
    expect(text).not.toMatch(/\d/);
    expect(text).not.toMatch(/more/);
  });

  it("copy.ts builds no fan-count string for a card to reach for", () => {
    // COMMENTS STRIPPED FIRST: the module explains at length why this figure
    // does not exist, and scanning the prose for the phrase it is warning about
    // fails on the warning itself.
    const src = fs
      .readFileSync(templateFile("copy.ts"), "utf-8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/.*$/gm, "");
    expect(src).not.toMatch(/more fans/);
    // The label that replaced it says what the row IS, with no figure in it.
    expect(RECENT_VOTERS_LABEL).toBe("Recent voters");
    expect(RECENT_VOTERS_LABEL).not.toMatch(/\d/);
  });

  /**
   * Guarded at the level of what a card SAYS, not how it computes.
   *
   * The first version of this test looked for one arithmetic shape
   * (`votesTotal - x.length`) and a mutation that wrote the same claim a
   * different way (`(total ?? 0) - fans.length`) walked straight past it. A
   * guard on the PHRASE cannot be dodged by rearranging the arithmetic: there
   * is no honest card that says "N more fans", because nothing measures fans.
   *
   * "more backers" is deliberately NOT banned — `backerCount` IS a headcount of
   * distinct people, so subtracting the backers drawn from it is sound.
   */
  it("no draw file writes a fan headcount", () => {
    for (const file of templateFileNames().filter((f) => f.startsWith("draw-"))) {
      const src = fs
        .readFileSync(templateFile(file), "utf-8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      expect(`${file}: ${/more (fans|voters|people|supporters)/i.test(src)}`).toBe(`${file}: false`);
    }
  });
});
