// ops-runner/src/__tests__/podcastIndexBakeoffScore.test.ts
import { id3TagEnd, levenshtein, nameAccuracy, speakerShares } from "../podcastIndex/bakeoff/score";

describe("levenshtein", () => {
  it("measures edit distance", () => {
    expect(levenshtein("fridman", "friedman")).toBe(1);
    expect(levenshtein("same", "same")).toBe(0);
  });
});

describe("nameAccuracy", () => {
  it("counts exact surname hits, near misses and full-name hits", () => {
    const text = "Lex Fridman here. Friedman asked. lex fridman again. Freedman too.";
    const r = nameAccuracy(text, ["Lex Fridman"]);
    expect(r.perName).toEqual([{ name: "Lex Fridman", exact: 2, near: 2, full: 2 }]);
    expect(r.accuracy).toBe(0.5);
  });

  it("is 1 when no name is mentioned at all", () => {
    expect(nameAccuracy("nothing here", ["Ada Lovelace"]).accuracy).toBe(1);
  });
});

describe("speakerShares", () => {
  it("returns speaker count and speaking-time shares, largest first", () => {
    const r = speakerShares([
      { speaker: "A", start: 0, end: 30, text: "x" },
      { speaker: "B", start: 30, end: 40, text: "y" },
      { speaker: "A", start: 40, end: 50, text: "z" },
    ]);
    expect(r.speakers).toBe(2);
    expect(r.shares).toEqual([0.8, 0.2]);
  });
});

describe("id3TagEnd", () => {
  it("returns 0 when the file has no ID3v2 tag", () => {
    expect(id3TagEnd(Buffer.from([0xff, 0xfb, 0x90, 0x00, 0, 0, 0, 0, 0, 0]))).toBe(0);
  });

  it("reads the syncsafe size and adds the 10-byte header", () => {
    // Lex Fridman #501's real header: ID3 v2.3, size bytes 08 53 5F 2B (an 18 MB tag of chapter art).
    const head = Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x08, 0x53, 0x5f, 0x2b]);
    expect(id3TagEnd(head)).toBe(((0x08 << 21) | (0x53 << 14) | (0x5f << 7) | 0x2b) + 10);
  });

  it("adds the 10-byte footer when the footer flag is set", () => {
    const head = Buffer.from([0x49, 0x44, 0x33, 0x04, 0x00, 0x10, 0x00, 0x00, 0x00, 0x05]);
    expect(id3TagEnd(head)).toBe(5 + 20);
  });
});
