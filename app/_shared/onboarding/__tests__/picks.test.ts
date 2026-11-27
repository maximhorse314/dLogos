import { fewerPicksLine, MIN_PICKS, pickCountLine, picksNeeded, PODCAST_PICKS } from "../picks";

describe("onboarding podcast picks: Continue needs 3, or all there are when fewer exist", () => {
  it("needs 3 whenever 3 or more can be picked, and keeps the step's own line", () => {
    for (const available of [3, 4, 18]) {
      expect(picksNeeded({ available, settled: true })).toBe(MIN_PICKS);
      expect(fewerPicksLine(PODCAST_PICKS, { available, settled: true })).toBeNull();
    }
  });

  it("needs 3 while the grid is still reading or has more pages, however few are shown", () => {
    expect(picksNeeded({ available: 0, settled: false })).toBe(MIN_PICKS);
    expect(picksNeeded({ available: 2, settled: false })).toBe(MIN_PICKS);
    expect(fewerPicksLine(PODCAST_PICKS, { available: 2, settled: false })).toBeNull();
  });

  it("takes all there are when fewer than 3 exist, and says so", () => {
    expect(picksNeeded({ available: 2, settled: true })).toBe(2);
    expect(picksNeeded({ available: 1, settled: true })).toBe(1);
    expect(fewerPicksLine(PODCAST_PICKS, { available: 2, settled: true })).toBe(
      "Select the 2 podcasts here, or search for more. You can always select more or change this later.",
    );
    expect(fewerPicksLine(PODCAST_PICKS, { available: 1, settled: true })).toBe(
      "Select the podcast here, or search for more. You can always select more or change this later.",
    );
  });

  it("lets a fan continue past a step with nothing to pick", () => {
    expect(picksNeeded({ available: 0, settled: true })).toBe(0);
    expect(fewerPicksLine(PODCAST_PICKS, { available: 0, settled: true })).toBe("No podcasts to pick from yet. Search for one, or continue.");
  });
});

describe("the footer's pick count", () => {
  it("counts down to what Continue needs, then counts the picks", () => {
    expect(pickCountLine(0, 3)).toBe("Pick 3");
    expect(pickCountLine(1, 3)).toBe("Pick 2 more");
    expect(pickCountLine(2, 3)).toBe("Pick 1 more");
    expect(pickCountLine(3, 3)).toBe("3 picked");
    expect(pickCountLine(5, 3)).toBe("5 picked");
  });

  it("says nothing when nothing is needed or picked (the speaker step)", () => {
    expect(pickCountLine(0, 0)).toBeNull();
    expect(pickCountLine(2, 0)).toBe("2 picked");
  });
});
