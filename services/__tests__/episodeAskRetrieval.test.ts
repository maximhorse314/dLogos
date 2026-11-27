import { selectContext, extractCitations, hmsToSeconds } from "@/services/episodes/askRetrieval";

const seg = (idx: number, start: number, text: string) => ({
  idx,
  start_ms: start,
  end_ms: start + 5000,
  speaker: "Host",
  text,
});

describe("selectContext", () => {
  it("prefers segments sharing terms with the question and includes neighbors", () => {
    const segments = [
      seg(0, 0, "totally unrelated chatter"),
      seg(1, 60000, "we discussed artificial intelligence safety at length"),
      seg(2, 65000, "the alignment problem is hard"),
      seg(3, 900000, "sports talk"),
    ];
    const { context } = selectContext(segments, "what did they say about AI safety?", 4000);
    expect(context).toContain("artificial intelligence safety");
    expect(context).toContain("alignment problem"); // neighbor window
    expect(context).not.toContain("sports talk");
  });
  it("caps context length", () => {
    const segments = Array.from({ length: 500 }, (_, i) => seg(i, i * 5000, `filler about topic ${i}`));
    const { context } = selectContext(segments, "topic", 2000);
    expect(context.length).toBeLessThanOrEqual(2200); // cap + one trailing block tolerance
  });
});

describe("extractCitations", () => {
  it("pulls [h:mm:ss] markers with seconds", () => {
    expect(extractCitations("They cover it at [1:02:03] and again [0:05:10].")).toEqual([
      { hms: "1:02:03", seconds: 3723 },
      { hms: "0:05:10", seconds: 310 },
    ]);
  });
});

describe("hmsToSeconds", () => {
  it("parses h:mm:ss and mm:ss", () => {
    expect(hmsToSeconds("1:02:03")).toBe(3723);
    expect(hmsToSeconds("05:10")).toBe(310);
  });
});
