import { hasPublicPledges, parseRailSort } from "../railSupporters";

/**
 * Once a nomination has public pledges, the sign card's supporters list opens on Pledgers:
 * the money is the social proof worth leading with. Without pledging, or with nobody public
 * in it, the list opens on Recent as before. An explicit choice always wins.
 */
describe("parseRailSort default", () => {
  it("opens on pledgers when pledging is live and there are public pledges", () => {
    expect(parseRailSort(undefined, true, true)).toBe("pledgers");
  });
  it("opens on recent when pledging is live but nobody public has pledged", () => {
    expect(parseRailSort(undefined, true, false)).toBe("recent");
  });
  it("opens on recent when pledging is off, whatever the board says", () => {
    expect(parseRailSort(undefined, false, true)).toBe("recent");
  });
  it("keeps an explicit, valid choice", () => {
    expect(parseRailSort("boosters", true, true)).toBe("boosters");
  });
});

describe("hasPublicPledges", () => {
  it("counts backers who are not private", () => {
    expect(hasPublicPledges({ unique_backers: "3", private_backer_count: "1" })).toBe(true);
    expect(hasPublicPledges({ unique_backers: 2, private_backer_count: 2 })).toBe(false);
  });
  it("is false for an unknown or empty stats row", () => {
    expect(hasPublicPledges(null)).toBe(false);
    expect(hasPublicPledges({})).toBe(false);
  });
});
