import {
  selectCarouselTemplates,
  buildHeroOrderMap,
  buildSlideShareUrl,
  moveInOrder,
} from "../heroCarousel";

describe("selectCarouselTemplates", () => {
  it("keeps only rows with a hero_order and sorts ascending", () => {
    const rows = [
      { slot: 3, hero_order: 2 },
      { slot: 1, hero_order: null },
      { slot: 5, hero_order: 1 },
      { slot: 2, hero_order: null },
    ];
    expect(selectCarouselTemplates(rows).map((r) => r.slot)).toEqual([5, 3]);
  });
});

describe("buildHeroOrderMap", () => {
  it("assigns 1-based positions to listed slots and null to the rest", () => {
    const map = buildHeroOrderMap([5, 3]);
    expect(map[5]).toBe(1);
    expect(map[3]).toBe(2);
    expect(map[1]).toBeNull();
    expect(map[9]).toBeNull();
  });
});

describe("buildSlideShareUrl", () => {
  it("always carries ?t=c{slot}", () => {
    expect(buildSlideShareUrl("https://dlogos.xyz", "joe-rogan", "@MichaelSaylor", 2)).toBe(
      "https://dlogos.xyz/podcasts/joe-rogan/guests/michaelsaylor?t=c2",
    );
  });
  it("adds ?ref only when a refCode is provided", () => {
    expect(buildSlideShareUrl("https://dlogos.xyz", "joe-rogan", "michaelsaylor", 1, "INV42")).toBe(
      "https://dlogos.xyz/podcasts/joe-rogan/guests/michaelsaylor?t=c1&ref=INV42",
    );
  });
});

describe("moveInOrder", () => {
  it("swaps an item up", () => {
    expect(moveInOrder([5, 3, 7], 1, "up")).toEqual([3, 5, 7]);
  });
  it("swaps an item down", () => {
    expect(moveInOrder([5, 3, 7], 1, "down")).toEqual([5, 7, 3]);
  });
  it("is a no-op at the boundaries", () => {
    expect(moveInOrder([5, 3, 7], 0, "up")).toEqual([5, 3, 7]);
    expect(moveInOrder([5, 3, 7], 2, "down")).toEqual([5, 3, 7]);
  });
});
