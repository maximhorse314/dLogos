// services/episodes episodeExcerpt: the display blurb lists and metadata cut from the stored show notes.
import { episodeExcerpt } from "@/services/episodes/rows";

describe("episodeExcerpt", () => {
  it("returns short text unchanged and undefined for empty input", () => {
    expect(episodeExcerpt("Short.", 300)).toBe("Short.");
    expect(episodeExcerpt(null, 300)).toBeUndefined();
    expect(episodeExcerpt(undefined, 300)).toBeUndefined();
    expect(episodeExcerpt("", 300)).toBeUndefined();
  });

  it("cuts at a word boundary and adds an ellipsis", () => {
    expect(episodeExcerpt("alpha beta gamma delta", 12)).toBe("alpha beta…");
  });

  it("hard-cuts a single long word", () => {
    expect(episodeExcerpt("x".repeat(20), 10)).toBe(`${"x".repeat(10)}…`);
  });

  it("hard-cuts when the only space falls before 60% of the limit", () => {
    expect(episodeExcerpt(`ab ${"y".repeat(20)}`, 10)).toBe(`ab ${"y".repeat(7)}…`);
  });
});
