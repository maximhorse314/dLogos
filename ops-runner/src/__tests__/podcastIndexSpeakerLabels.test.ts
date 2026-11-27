// ops-runner/src/__tests__/podcastIndexSpeakerLabels.test.ts
import {
  MAX_OPENING_CHARS,
  formatHms,
  labelSamples,
  labelStats,
  openingWindow,
  renderLabels,
  type SpeakerSegment,
} from "../podcastIndex/speakers/labels";

const MIN = 60_000;
const seg = (idx: number, start: number, end: number | null, label: string | null, text: string, speaker?: string | null): SpeakerSegment => ({
  idx,
  start_ms: start,
  end_ms: end,
  speaker: speaker === undefined ? (label ? `Speaker ${label.slice(1)}` : null) : speaker,
  speaker_label: label,
  text,
});

describe("labelStats", () => {
  const segs = [
    seg(0, 0, MIN, "S0", "Welcome, I'm Joe Rogan."),
    seg(1, MIN, 2 * MIN, "S1", "Thanks Joe."),
    seg(2, 2 * MIN, 3 * MIN, "S0", "So, Dan."),
    seg(3, 3 * MIN, 3 * MIN + 30_000, "S0", "Tell me."),
    seg(4, 4 * MIN, null, "S1", "Sure."),
  ];

  it("sums speaking time, counts turns (not segments) and records the first turn", () => {
    const [s0, s1] = labelStats(segs);
    expect(s0).toMatchObject({ label: "S0", display: "Speaker 0", speakingMs: 2.5 * MIN, turns: 2, firstSpokenMs: 0, generic: true });
    expect(s1).toMatchObject({ label: "S1", speakingMs: MIN, turns: 2, firstSpokenMs: MIN });
  });

  it("uses the publisher's name as the label of a feed transcript", () => {
    const [st] = labelStats([seg(0, 0, 1000, null, "hi", "Joe Rogan")]);
    expect(st).toMatchObject({ label: "Joe Rogan", generic: false });
  });

  it("ignores segments with no speaker at all", () => {
    expect(labelStats([seg(0, 0, 1000, null, "hi", null)])).toEqual([]);
  });
});

describe("openingWindow", () => {
  it("covers ten minutes for two voices who both speak early", () => {
    const segs = [seg(0, 0, MIN, "S0", "a"), seg(1, MIN, 2 * MIN, "S1", "b"), seg(2, 11 * MIN, 12 * MIN, "S0", "late")];
    const w = openingWindow(segs, labelStats(segs));
    expect(w.text).toBe("[00:00:00] (S0) a\n[00:01:00] (S1) b");
    expect(w.endMs).toBe(2 * MIN);
  });

  it("widens to twenty minutes when a voice first speaks late or there are three", () => {
    const segs = [seg(0, 0, MIN, "S0", "a"), seg(1, 12 * MIN, 13 * MIN, "S1", "b")];
    expect(openingWindow(segs, labelStats(segs)).text).toContain("(S1) b");
  });

  it("stops at the character cap", () => {
    const long = "x".repeat(1000);
    const segs = Array.from({ length: 60 }, (_, i) => seg(i, i * 1000, i * 1000 + 1000, `S${i % 2}`, long));
    expect(openingWindow(segs, labelStats(segs)).text.length).toBeLessThanOrEqual(MAX_OPENING_CHARS);
  });
});

describe("labelSamples", () => {
  it("shows a late voice's first two turns with the line before each", () => {
    const segs = [
      seg(0, 0, MIN, "S0", "a"),
      seg(1, 25 * MIN, 26 * MIN, "S0", "Joining us now, Jane Doe."),
      seg(2, 26 * MIN, 27 * MIN, "S2", "Thanks for having me."),
      seg(3, 27 * MIN, 28 * MIN, "S2", "Still me."),
      seg(4, 28 * MIN, 29 * MIN, "S0", "Jane, what happened?"),
      seg(5, 29 * MIN, 30 * MIN, "S2", "Well."),
    ];
    const out = labelSamples(segs, labelStats(segs), 20 * MIN);
    expect(out).toBe(
      "S2:\n[00:26:00] (S0) Joining us now, Jane Doe. / (S2) Thanks for having me.\n[00:29:00] (S0) Jane, what happened? / (S2) Well.",
    );
  });

  it("says (none) when every voice spoke in the opening", () => {
    const segs = [seg(0, 0, MIN, "S0", "a")];
    expect(labelSamples(segs, labelStats(segs), 20 * MIN)).toBe("(none)");
  });
});

describe("renderLabels and formatHms", () => {
  it("formats times and lines", () => {
    expect(formatHms(3_725_000)).toBe("01:02:05");
    const segs = [seg(0, 0, 2 * MIN, "S0", "a", "Joe Rogan")];
    expect(renderLabels(labelStats(segs))).toBe('S0 (currently "Joe Rogan"): 2 min speaking, 1 turns, first at 00:00:00');
  });
});
