// ops-runner/src/__tests__/podcastIndexSpeakerNaming.test.ts
import { promptRegistry } from "@/constants/ai_prompt_registry";
import type { SpeakerNaming } from "@/schemas/podcast-index";
import type { SpeakerCandidate } from "../podcastIndex/speakers/candidates";
import { labelStats, type SpeakerSegment } from "../podcastIndex/speakers/labels";
import { llmCostUsd, type Generate } from "../podcastIndex/speakers/llm";
import {
  DESCRIPTION_CHARS,
  nameLabels,
  namingVariables,
  transcriptHaystack,
  verifyNaming,
  type NamingContext,
} from "../podcastIndex/speakers/naming";

const seg = (idx: number, label: string, text: string, speaker = `Speaker ${label.slice(1)}`): SpeakerSegment => ({
  idx, start_ms: idx * 60_000, end_ms: idx * 60_000 + 60_000, speaker, speaker_label: label, text,
});
const SEGS = [
  seg(0, "S0", "Welcome back to the show. I'm Joe Rogan, and I'm here with Dan McClellan."),
  seg(1, "S1", "Thanks for having me, Joe."),
  seg(2, "S0", "Jamie, pull that up."),
  seg(3, "S2", "Pulling it up now."),
];
const CANDIDATES: SpeakerCandidate[] = [
  { key: "c1", name: "Joe Rogan", profileId: "p-joe", roleHint: "host", sources: ["host"], aliases: [] },
  { key: "c2", name: "Jamie Dimon", profileId: "p-dimon", roleHint: "guest", sources: ["nominee"], aliases: [] },
];
const ctx = (over: Partial<NamingContext> = {}): NamingContext => ({
  podcastName: "The Joe Rogan Experience",
  title: "#2562 - Dan McClellan",
  description: "Dan McClellan is a scholar of the Bible.",
  candidates: CANDIDATES,
  stats: labelStats(SEGS),
  segments: SEGS,
  ...over,
});
type Item = SpeakerNaming["speakers"][number];
const item = (over: Partial<Item>): Item => ({ label: "S0", candidate_key: null, name: null, role: "unknown", confidence: 0.9, descriptor: "", evidence: "", ...over });
const run = (items: Item[], c = ctx()) => verifyNaming({ speakers: items }, c, transcriptHaystack(c.segments));

describe("verifyNaming", () => {
  it("keeps a candidate pick whose quote names them in full", () => {
    const [s0] = run([item({ label: "S0", candidate_key: "c1", role: "host", evidence: "I'm Joe Rogan" })]);
    expect(s0).toMatchObject({ name: "Joe Rogan", candidateKey: "c1", fullName: true, spokenNorm: "joe rogan", nameSource: "transcript", role: "host" });
  });

  it("keeps a free name and records that the title credits it", () => {
    const [, s1] = run([item({ label: "S1", name: "Dan McClellan", role: "guest", evidence: "I'm here with Dan McClellan", descriptor: "Bible scholar" })]);
    expect(s1).toMatchObject({ name: "Dan McClellan", fullName: true, nameSource: "title", descriptor: "Bible scholar" });
  });

  it("a first-name quote never carries the full name: 'Jamie' stays one token", () => {
    const [, , s2] = run([item({ label: "S2", candidate_key: "c2", role: "producer", evidence: "Jamie, pull that up." })]);
    expect(s2).toMatchObject({ name: "Jamie", candidateKey: "c2", fullName: false, spokenNorm: "jamie" });
  });

  it("Review Focus #1: a first-name-only quote from a short voice stays one token even when the description credits the full name", () => {
    // The producer says almost nothing; the nominee is in the description. Only "Jamie" was said to this voice.
    const c = ctx({ description: "Jamie Dimon, CEO of JPMorgan Chase, joins Joe." });
    const [, , s2] = run([item({ label: "S2", candidate_key: "c2", role: "producer", evidence: "Jamie, pull that up." })], c);
    expect(s2).toMatchObject({ name: "Jamie", fullName: false, spokenNorm: "jamie" });
  });

  it("a long-speaking guest named by first name in the transcript keeps the full name the description credits", () => {
    const guest = Array.from({ length: 6 }, (_, i) => seg(10 + i, "S3", `Point ${i} about banking.`));
    const segs = [...SEGS, seg(9, "S0", "Jamie, great to have you."), ...guest];
    const c = ctx({ description: "Jamie Dimon, CEO of JPMorgan Chase, joins Joe.", segments: segs, stats: labelStats(segs) });
    const s3 = run([item({ label: "S3", candidate_key: "c2", role: "guest", evidence: "Jamie, great to have you." })], c).find((n) => n.label === "S3");
    expect(s3).toMatchObject({ name: "Jamie Dimon", fullName: true, spokenNorm: "jamie dimon", nameSource: "description" });
  });

  it("a quote that is not in the text makes the label unnamed", () => {
    const [, s1] = run([item({ label: "S1", name: "Bart Ehrman", role: "guest", evidence: "I'm here with Bart Ehrman" })]);
    expect(s1).toMatchObject({ name: null, role: "guest" });
  });

  it("a real quote that does not contain the name makes the label unnamed", () => {
    const [, s1] = run([item({ label: "S1", name: "Dan McClellan", evidence: "Thanks for having me, Joe." })]);
    expect(s1.name).toBeNull();
  });

  it("a low-confidence or junk name is unnamed", () => {
    const out = run([
      item({ label: "S0", candidate_key: "c1", evidence: "I'm Joe Rogan", confidence: 0.3 }),
      item({ label: "S1", name: "Guest", evidence: "Thanks for having me, Joe." }),
    ]);
    expect(out.map((n) => n.name)).toEqual([null, null, null]);
  });

  it("a label the model skipped is unnamed", () => {
    expect(run([]).map((n) => [n.label, n.name, n.role])).toEqual([["S0", null, "unknown"], ["S1", null, "unknown"], ["S2", null, "unknown"]]);
  });

  it("a publisher's labelled voice keeps its name when the model skips it", () => {
    const segs = [seg(0, "Joe Rogan", "Welcome back.", "Joe Rogan")];
    const [n] = run([], ctx({ segments: segs, stats: labelStats(segs) }));
    expect(n).toMatchObject({ name: "Joe Rogan", nameSource: "feed_transcript", fullName: true, spokenNorm: "joe rogan" });
  });
});

describe("namingVariables", () => {
  it("fills exactly the prompt's declared variables and truncates the description", () => {
    const vars = namingVariables(ctx({ description: "x".repeat(5000) }));
    expect(Object.keys(vars).sort()).toEqual([...promptRegistry["episode.speakers"].declaredVars].sort());
    expect(vars.episode_description).toHaveLength(DESCRIPTION_CHARS);
    expect(vars.candidates.split("\n")[0]).toBe("c1: Joe Rogan; role hint: host; why: host");
  });
});

describe("nameLabels", () => {
  it("calls episode.speakers once and returns the verified names with the usage", async () => {
    const generate = jest.fn(async () => ({
      data: { speakers: [item({ label: "S0", candidate_key: "c1", evidence: "I'm Joe Rogan", role: "host" })] },
      usage: { provider: "claude", model: "claude-haiku-4-5", tokensIn: 1000, tokensOut: 100 },
    }));
    const out = await nameLabels(generate as unknown as Generate, ctx());
    expect(generate).toHaveBeenCalledTimes(1);
    expect((generate.mock.calls[0] as unknown as [{ promptKey: string }])[0].promptKey).toBe("episode.speakers");
    expect(out.named[0].name).toBe("Joe Rogan");
    expect(llmCostUsd([out.usage], { llmUsdPerMTokIn: 1, llmUsdPerMTokOut: 5 })).toBe(0.0015);
  });
});
