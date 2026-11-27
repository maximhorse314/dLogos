import { computeTargetSize } from "../clientImageResize";

describe("computeTargetSize", () => {
  it("leaves images already within the box unchanged", () => {
    expect(computeTargetSize(1200, 630, 1200, 630)).toEqual({ width: 1200, height: 630 });
    expect(computeTargetSize(800, 400, 1200, 630)).toEqual({ width: 800, height: 400 });
  });

  it("scales down a too-wide image to the max width, preserving aspect ratio", () => {
    // 2400x1260 (same 1200:630 ratio) → 1200x630
    expect(computeTargetSize(2400, 1260, 1200, 630)).toEqual({ width: 1200, height: 630 });
  });

  it("scales by the more constraining dimension (height-bound)", () => {
    // 1200x1200 into a 1200x630 box → limited by height: scale = 630/1200 = 0.525
    expect(computeTargetSize(1200, 1200, 1200, 630)).toEqual({ width: 630, height: 630 });
  });

  it("scales by the more constraining dimension (width-bound)", () => {
    // 3000x630 into 1200x630 → limited by width: scale = 1200/3000 = 0.4
    expect(computeTargetSize(3000, 630, 1200, 630)).toEqual({ width: 1200, height: 252 });
  });

  it("never upscales", () => {
    expect(computeTargetSize(600, 315, 1200, 630)).toEqual({ width: 600, height: 315 });
  });
});
