// ops-runner/src/__tests__/podcastIndexSpeakerResolve.test.ts
import type { Generate } from "../podcastIndex/speakers/llm";
import { resolveLabels, type LabelToResolve } from "../podcastIndex/speakers/resolve";
import type { ScoreContext } from "../podcastIndex/speakers/score";
import { breakTie } from "../podcastIndex/speakers/tiebreak";
import { prof } from "./helpers/speakerProfiles";

const dan = prof("p-dan", "Dan", "McClellan", { bio: "Bible scholar" });
const otherDan = prof("p-dan2", "Dan", "McClellan", { bio: "Baseball coach" });

const ctx = (over: Partial<ScoreContext> = {}): ScoreContext => ({
  nameNorm: "dan mcclellan", spokenNorm: "dan mcclellan", fullName: true, descriptor: "", credited: true, showCategories: [],
  hostIds: new Set(), nomineeIds: new Set(), priorIds: new Set(), identifiedIds: new Set(),
  noteHandleIds: new Set(), noteLinkIds: new Set(), showAliasIds: new Set(), globalAliasIds: new Set(), publicExactCount: 1,
  ...over,
});
const item = (label: string, pool = [dan], over: Partial<ScoreContext> = {}): LabelToResolve => ({
  label, ctx: ctx(over), pool,
  tiebreakInput: { name: "Dan McClellan", descriptor: "Bible scholar", evidence: "with Dan McClellan", showName: "JRE", episodeTitle: "#2562" },
});
const OPTS = { threshold: 0.85, margin: 0.15 };

describe("resolveLabels", () => {
  it("HARD RULE one-per-episode: a profile links to one label; the other stays unmatched", async () => {
    const out = await resolveLabels([item("S1"), item("S2")], { ...OPTS, taken: new Set() }, jest.fn());
    expect(out.map((r) => [r.label, r.resolution, r.profileId])).toEqual([["S1", "resolved", "p-dan"], ["S2", "unmatched", null]]);
  });

  it("on an equal score the longer speaker takes the profile, not the earlier label", async () => {
    const out = await resolveLabels([{ ...item("S1"), speakingMs: 20_000 }, { ...item("S2"), speakingMs: 2_400_000 }], { ...OPTS, taken: new Set() }, jest.fn());
    expect(out.map((r) => [r.label, r.resolution, r.profileId])).toEqual([["S1", "unmatched", null], ["S2", "resolved", "p-dan"]]);
  });

  it("a locked row's profile is already taken", async () => {
    const [r] = await resolveLabels([item("S1")], { ...OPTS, taken: new Set(["p-dan"]) }, jest.fn());
    expect(r.resolution).toBe("unmatched");
    expect(r.candidates.map((c) => c.profile_id)).toEqual(["p-dan"]);
  });

  it("a close call goes to the tiebreak and links its pick", async () => {
    const tiebreak = jest.fn(async () => "p-dan2");
    // Two public Dan McClellans: one a host (0.8), one a nominee seen before (0.85). Lead 0.05.
    const [r] = await resolveLabels(
      [item("S1", [dan, otherDan], { credited: false, publicExactCount: 2, hostIds: new Set(["p-dan"]), nomineeIds: new Set(["p-dan2"]), priorIds: new Set(["p-dan2"]) })],
      { ...OPTS, taken: new Set() },
      tiebreak,
    );
    expect(tiebreak).toHaveBeenCalledTimes(1);
    expect(r).toMatchObject({ resolution: "resolved", profileId: "p-dan2", method: "llm_tiebreak", confidence: 0.85 });
  });

  it("a tiebreak answer of neither makes the row ambiguous, with both candidates for review", async () => {
    const [r] = await resolveLabels(
      [item("S1", [dan, otherDan], { credited: false, publicExactCount: 2, hostIds: new Set(["p-dan"]), nomineeIds: new Set(["p-dan2"]), priorIds: new Set(["p-dan2"]) })],
      { ...OPTS, taken: new Set() },
      async () => null,
    );
    expect(r).toMatchObject({ resolution: "ambiguous", profileId: null });
    expect(r.candidates.map((c) => c.profile_id)).toEqual(["p-dan2", "p-dan"]);
  });

  it("returns results in the order the labels were given", async () => {
    const strong = item("S9", [dan], { hostIds: new Set(["p-dan"]) });
    const out = await resolveLabels([item("S1", []), strong], { ...OPTS, taken: new Set() }, jest.fn());
    expect(out.map((r) => r.label)).toEqual(["S1", "S9"]);
  });
});

describe("breakTie", () => {
  it("maps A and B to profile ids and null to neither", async () => {
    const usage = { provider: "claude", model: "m", tokensIn: 10, tokensOut: 2 };
    const g = (choice: "A" | "B" | null) => (async () => ({ data: { choice, reason: "" }, usage })) as unknown as Generate;
    const input = item("S1").tiebreakInput;
    expect((await breakTie(g("A"), input, dan, otherDan)).profileId).toBe("p-dan");
    expect((await breakTie(g("B"), input, dan, otherDan)).profileId).toBe("p-dan2");
    expect((await breakTie(g(null), input, dan, otherDan)).profileId).toBeNull();
  });

  it("sends each option's name, handle and bio", async () => {
    const generate = jest.fn(async () => ({ data: { choice: null, reason: "" }, usage: { provider: "c", model: null, tokensIn: 0, tokensOut: 0 } }));
    await breakTie(generate as unknown as Generate, item("S1").tiebreakInput, prof("a", "Dan", "McClellan", { x_handle: "@dan", bio: "Bible scholar" }), otherDan);
    const vars = (generate.mock.calls[0] as unknown as [{ promptKey: string; variables: Record<string, string> }])[0];
    expect(vars.promptKey).toBe("speakers.resolve_tiebreak");
    expect(vars.variables.option_a).toBe("Dan McClellan (@dan): Bible scholar");
  });
});
