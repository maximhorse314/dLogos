import { parseLadder, formatLadder, ladderChanged } from "../logic";

describe("ladder editor", () => {
  it("sorts and dedupes, because two rungs at one number are one rung", () => {
    expect(parseLadder("100, 5,10, 5")).toEqual({ ok: true, ladder: [5, 10, 100] });
  });

  it("takes untidy spacing and a trailing comma", () => {
    expect(parseLadder("  5 ,10,  ")).toEqual({ ok: true, ladder: [5, 10] });
  });

  it("names the part it could not read", () => {
    const result = parseLadder("5, ten, 20");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toContain("\"ten\"");
  });

  it("refuses decimals and negatives rather than rounding them into a rung", () => {
    expect(parseLadder("5.5").ok).toBe(false);
    expect(parseLadder("-5").ok).toBe(false);
    expect(parseLadder("0").ok).toBe(false);
  });

  it("refuses an empty ladder and points at the switch instead", () => {
    const result = parseLadder("   ");
    expect(result.ok).toBe(false);
    expect(!result.ok && result.reason).toMatch(/switch it off/);
  });

  it("caps the rung count", () => {
    const twentyOne = Array.from({ length: 21 }, (_, i) => i + 1).join(",");
    expect(parseLadder(twentyOne).ok).toBe(false);
    const twenty = Array.from({ length: 20 }, (_, i) => i + 1).join(",");
    expect(parseLadder(twenty).ok).toBe(true);
  });

  // podcast.new_nomination means "a NEW guest reached their first N votes". A
  // second rung has the same guest announce themselves as new twice.
  it("locks podcast.new_nomination to a single rung", () => {
    expect(parseLadder("5", "podcast.new_nomination")).toEqual({ ok: true, ladder: [5] });
    const two = parseLadder("5, 10", "podcast.new_nomination");
    expect(two.ok).toBe(false);
    expect(!two.ok && two.reason).toMatch(/one rung only/);
  });

  it("round-trips through the text field", () => {
    expect(formatLadder([5, 10, 25])).toBe("5, 10, 25");
    expect(parseLadder(formatLadder([5, 10, 25]))).toEqual({ ok: true, ladder: [5, 10, 25] });
    expect(formatLadder(null)).toBe("");
  });

  it("spots a real change, and only a real one", () => {
    expect(ladderChanged([5, 10], [5, 10])).toBe(false);
    expect(ladderChanged([5, 10, 25], [5, 10])).toBe(true);
    expect(ladderChanged([5], null)).toBe(true);
  });
});
