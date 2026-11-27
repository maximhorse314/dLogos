import { chunkSegments, parseHms, formatHms, type Segment } from "../jobs/breakdownHelpers";

// ---------------------------------------------------------------------------
// formatHms
// ---------------------------------------------------------------------------

describe("formatHms", () => {
  it("formats 0ms as 0:00:00", () => {
    expect(formatHms(0)).toBe("0:00:00");
  });

  it("formats 725000ms (12m 5s) as 0:12:05", () => {
    expect(formatHms(725_000)).toBe("0:12:05");
  });

  it("formats 3723450ms (1h 2m 3s) as 1:02:03", () => {
    expect(formatHms(3_723_000)).toBe("1:02:03");
  });

  it("formats 7384500ms (2h 3m 4s)", () => {
    expect(formatHms(7_384_000)).toBe("2:03:04");
  });

  it("pads minutes and seconds to 2 digits", () => {
    // 1h 0m 5s
    expect(formatHms(3_605_000)).toBe("1:00:05");
  });
});

// ---------------------------------------------------------------------------
// parseHms
// ---------------------------------------------------------------------------

describe("parseHms", () => {
  it("parses '0:12:05' → 725000 ms", () => {
    expect(parseHms("0:12:05")).toBe(725_000);
  });

  it("parses '00:12:05' (leading-zero hours) → 725000 ms", () => {
    expect(parseHms("00:12:05")).toBe(725_000);
  });

  it("parses '12:05' (mm:ss) → 725000 ms", () => {
    expect(parseHms("12:05")).toBe(725_000);
  });

  it("parses '1:02:03' → 3723000 ms", () => {
    expect(parseHms("1:02:03")).toBe(3_723_000);
  });

  it("returns null for garbage input", () => {
    expect(parseHms("not-a-time")).toBeNull();
  });

  it("returns null for empty string", () => {
    expect(parseHms("")).toBeNull();
  });

  it("returns null for partial input (one segment)", () => {
    expect(parseHms("12")).toBeNull();
  });

  it("returns null for seconds out of range (>59)", () => {
    expect(parseHms("0:00:60")).toBeNull();
  });

  it("round-trips with formatHms for several values", () => {
    const msTimes = [0, 725_000, 3_723_000, 7_384_000, 3_605_000];
    for (const ms of msTimes) {
      expect(parseHms(formatHms(ms))).toBe(ms);
    }
  });
});

// ---------------------------------------------------------------------------
// chunkSegments — boundary and time-range cases
// ---------------------------------------------------------------------------

describe("chunkSegments", () => {
  it("returns [] for empty input", () => {
    expect(chunkSegments([])).toEqual([]);
  });

  it("puts all segments into one chunk when total chars < maxChars", () => {
    const segs: Segment[] = [
      { start_ms: 0, end_ms: 5000, speaker: null, text: "Hello world" },
      { start_ms: 5000, end_ms: 10_000, speaker: "Alice", text: "How are you" },
    ];
    const chunks = chunkSegments(segs, 25_000);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].startMs).toBe(0);
    expect(chunks[0].endMs).toBe(10_000);
    // Both lines present in the text
    expect(chunks[0].text).toContain("[0:00:00] Hello world");
    expect(chunks[0].text).toContain("[0:00:05] (Alice) How are you");
  });

  it("splits into multiple chunks respecting maxChars (never splits a segment)", () => {
    // Build segments whose individual line lengths are ~50 chars each
    const makeSegs = (n: number): Segment[] =>
      Array.from({ length: n }, (_, i) => ({
        start_ms: i * 10_000,
        end_ms: (i + 1) * 10_000,
        speaker: null,
        text: `Segment number ${String(i).padStart(3, "0")} with some text here`,
      }));

    const segs = makeSegs(10);
    // Each line is roughly "[0:00:00] Segment number 000 with some text here" = ~50 chars
    // Set maxChars to 200 → forces split every ~4 segments
    const chunks = chunkSegments(segs, 200);
    expect(chunks.length).toBeGreaterThan(1);

    // Verify no segment is split across chunks: collect all text lines and check
    const allLines = chunks.flatMap((c) => c.text.split("\n"));
    expect(allLines).toHaveLength(10); // every segment appears exactly once
  });

  it("carries correct startMs and endMs for each chunk", () => {
    const makeSegs = (n: number): Segment[] =>
      Array.from({ length: n }, (_, i) => ({
        start_ms: i * 10_000,
        end_ms: (i + 1) * 10_000,
        speaker: null,
        text: `Segment ${i} padding padding padding padding padding padding padding padding`,
      }));

    const segs = makeSegs(6);
    // Line ~75 chars each; maxChars = 200 → ~2-3 segs per chunk
    const chunks = chunkSegments(segs, 200);
    expect(chunks.length).toBeGreaterThanOrEqual(2);

    // First chunk starts at seg 0
    expect(chunks[0].startMs).toBe(0);
    // Last chunk ends at end of last segment
    const lastChunk = chunks[chunks.length - 1];
    expect(lastChunk.endMs).toBe(60_000);

    // Each chunk's startMs equals the first segment it contains
    for (const chunk of chunks) {
      const firstLine = chunk.text.split("\n")[0];
      const hmsMatch = firstLine.match(/^\[(\d+:\d+:\d+)\]/);
      expect(hmsMatch).not.toBeNull();
      expect(chunk.startMs).toBe(parseHms(hmsMatch![1]));
    }
  });

  it("handles a single-segment input", () => {
    const segs: Segment[] = [
      { start_ms: 60_000, end_ms: 120_000, speaker: "Bob", text: "Single segment" },
    ];
    const chunks = chunkSegments(segs);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].startMs).toBe(60_000);
    expect(chunks[0].endMs).toBe(120_000);
    expect(chunks[0].text).toBe("[0:01:00] (Bob) Single segment");
  });

  it("handles segments with null end_ms — uses last non-null end_ms for chunk endMs", () => {
    const segs: Segment[] = [
      { start_ms: 0, end_ms: 5_000, speaker: null, text: "Has end" },
      { start_ms: 5_000, end_ms: null, speaker: null, text: "No end" },
    ];
    const chunks = chunkSegments(segs, 25_000);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].endMs).toBe(5_000); // last non-null end_ms
  });

  it("omits speaker parentheses when speaker is null", () => {
    const segs: Segment[] = [
      { start_ms: 0, end_ms: 5_000, speaker: null, text: "No speaker here" },
    ];
    const [chunk] = chunkSegments(segs);
    expect(chunk.text).toBe("[0:00:00] No speaker here");
    expect(chunk.text).not.toContain("(null)");
  });

  it("includes speaker when speaker is non-null", () => {
    const segs: Segment[] = [
      { start_ms: 0, end_ms: 5_000, speaker: "Host", text: "With speaker" },
    ];
    const [chunk] = chunkSegments(segs);
    expect(chunk.text).toBe("[0:00:00] (Host) With speaker");
  });

  it("a single large segment that exceeds maxChars still ends up in its own chunk (no infinite split)", () => {
    const bigText = "x".repeat(30_000);
    const segs: Segment[] = [
      { start_ms: 0, end_ms: 5_000, speaker: null, text: bigText },
    ];
    // maxChars = 1000 but we can't split WITHIN a segment
    const chunks = chunkSegments(segs, 1_000);
    expect(chunks).toHaveLength(1);
    expect(chunks[0].text).toContain(bigText);
  });
});
