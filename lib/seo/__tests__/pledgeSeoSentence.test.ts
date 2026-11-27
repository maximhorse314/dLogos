import { buildPledgeSeoSentence } from "../pledgeSeoSentence";

describe("buildPledgeSeoSentence", () => {
  it("returns empty string when there are no pledges yet", () => {
    expect(
      buildPledgeSeoSentence({ pledge_count: 0, total_amount_cents: 0, unique_backers: 0 })
    ).toBe("");
  });

  it("returns empty string for undefined stats (e.g. RPC failure)", () => {
    expect(buildPledgeSeoSentence(undefined)).toBe("");
  });

  it("states the total and backer count, plural", () => {
    const sentence = buildPledgeSeoSentence({
      pledge_count: 3,
      total_amount_cents: 123456,
      unique_backers: 12,
    });
    expect(sentence).toContain("$1,235");
    expect(sentence).toContain("12 backers");
    expect(sentence).toContain("so far.");
  });

  it("uses the singular for exactly one backer", () => {
    const sentence = buildPledgeSeoSentence({
      pledge_count: 1,
      total_amount_cents: 5000,
      unique_backers: 1,
    });
    expect(sentence).toContain("1 backer ");
    expect(sentence).not.toContain("1 backers");
  });
});
