// ops-runner/src/__tests__/podcastIndexSpeakerPlan.test.ts
import { JobFailure } from "../podcastIndex/jobs/failure";
import { identifyEligible } from "../podcastIndex/speakers/eligibility";
import type { SpeakerSegment } from "../podcastIndex/speakers/labels";
import type { Generate } from "../podcastIndex/speakers/llm";
import { planEpisodeSpeakers, type PlanDeps } from "../podcastIndex/speakers/plan";
import type { ResolverProfile } from "../podcastIndex/speakers/profiles";
import type { IdentifyState, SpeakerEpisode, SpeakerRepo } from "../podcastIndex/speakers/repo";
import { DEFAULT_SPEAKER_SETTINGS, type SpeakerNaming } from "@/schemas/podcast-index";
import { speakerSettings } from "./helpers/indexSettings";
import { prof } from "./helpers/speakerProfiles";

const MIN = 60_000;
const joe = prof("p-joe", "Joe", "Rogan");
const dan = prof("p-dan", "Dan", "McClellan", { x_handle: "@danmcclellan" });
const EP: SpeakerEpisode = {
  id: "e1", podcast_id: "pod", title: "#2562 - Dan McClellan", description: "Dan McClellan is a scholar. Follow @danmcclellan",
  date_published: "2026-10-07T17:00:00Z", podcast_name: "The Joe Rogan Experience", podcast_categories: [],
};
const seg = (idx: number, start: number, end: number, label: string, text: string): SpeakerSegment => ({
  idx, start_ms: start, end_ms: end, speaker: `Speaker ${label.slice(1)}`, speaker_label: label, text,
});
const SEGS = [
  seg(0, 0, MIN, "S0", "Welcome back. I'm Joe Rogan, and I'm here with Dan McClellan."),
  seg(1, MIN, 11 * MIN, "S1", "Thanks for having me, Joe."),
  seg(2, 11 * MIN, 12 * MIN, "S0", "Jamie, pull that up."),
  seg(3, 12 * MIN, 13 * MIN, "S2", "Pulling it up now."),
];
type Item = SpeakerNaming["speakers"][number];
const it_ = (over: Partial<Item>): Item => ({ label: "S0", candidate_key: null, name: null, role: "unknown", confidence: 0.9, descriptor: "", evidence: "", ...over });
const DEFAULT_REPLY: Item[] = [
  it_({ label: "S0", candidate_key: "c1", role: "host", evidence: "I'm Joe Rogan" }),
  it_({ label: "S1", candidate_key: "c2", role: "guest", evidence: "I'm here with Dan McClellan", descriptor: "Bible scholar" }),
  it_({ label: "S2", name: "Jamie", role: "producer", evidence: "Jamie, pull that up." }),
];

function repo(over: Partial<SpeakerRepo> & { states?: IdentifyState[]; byName?: Record<string, ResolverProfile[]> } = {}): SpeakerRepo {
  const byName = over.byName ?? { "Joe Rogan": [joe], "Dan McClellan": [dan] };
  return {
    loadEpisode: jest.fn(async () => EP),
    loadSegments: jest.fn(async () => SEGS),
    loadHosts: jest.fn(async () => [joe]),
    loadPriorProfiles: jest.fn(async () => []),
    loadNominees: jest.fn(async () => []),
    loadShowAliases: jest.fn(async () => []),
    loadGlobalAliases: jest.fn(async () => []),
    loadIdentifyStates: jest.fn(async () => over.states ?? []),
    loadProfiles: jest.fn(async () => []),
    findProfilesByName: jest.fn(async (names: string[]) => names.flatMap((n) => byName[n] ?? [])),
    findProfilesByHandles: jest.fn(async (h: string[]) => (h.includes("danmcclellan") ? [dan] : [])),
    findProfilesBySlugs: jest.fn(async () => []),
    loadExistingRows: jest.fn(async () => []),
    ...over,
  };
}
const usage = { provider: "claude", model: "claude-haiku-4-5", tokensIn: 100, tokensOut: 10 };
const gen = (items: Item[] = DEFAULT_REPLY, tiebreak: unknown = { choice: null, reason: "" }) =>
  jest.fn(async (args: { promptKey: string }) =>
    args.promptKey === "episode.speakers" ? { data: { speakers: items }, usage } : { data: tiebreak, usage },
  ) as unknown as Generate & jest.Mock;
const deps = (r: SpeakerRepo, g: Generate = gen(), over: Partial<PlanDeps> = {}): PlanDeps => ({ repo: r, generate: g, settings: speakerSettings(), ...over });

describe("identifyEligible", () => {
  const base = { role: "guest" as const, name: "Bart Ehrman", spokenNorm: "bart ehrman", fullName: true, speakingMs: 10 * MIN, credited: false };
  const floor = DEFAULT_SPEAKER_SETTINGS.creation.minSpeakingMs;
  it("a named guest who spoke past the floor is eligible, on any show", () => expect(identifyEligible(base, floor)).toBe(true));
  it("a guest speaking 2 minutes is eligible at the default floor (119 s not, 120 s yes)", () => {
    expect(identifyEligible({ ...base, speakingMs: 119_000 }, floor)).toBe(false);
    expect(identifyEligible({ ...base, speakingMs: 120_000 }, floor)).toBe(true);
  });
  it("a credited guest is eligible even when brief", () => expect(identifyEligible({ ...base, speakingMs: MIN / 2, credited: true }, floor)).toBe(true));
  it.each([
    ["a host", { ...base, role: "host" as const }],
    ["a first name only", { ...base, fullName: false, spokenNorm: "bart" }],
    ["a brief uncredited voice", { ...base, speakingMs: MIN }],
  ])("%s is not eligible", (_l, row) => expect(identifyEligible(row, floor)).toBe(false));
});

describe("planEpisodeSpeakers", () => {
  it("links the host and the noted guest, keeps a first name unlinked, and maps every label", async () => {
    const plan = await planEpisodeSpeakers(deps(repo()), "e1");
    expect(plan.rows.map((r) => [r.label, r.name, r.resolution, r.profile_id, r.resolution_method])).toEqual([
      ["S0", "Joe Rogan", "resolved", "p-joe", "host_registry"],
      ["S1", "Dan McClellan", "resolved", "p-dan", "x_handle"],
      ["S2", "Jamie", "unmatched", null, null],
    ]);
    expect(plan.speakerMap).toEqual({ S0: "Joe Rogan", S1: "Dan McClellan", S2: "Jamie" });
    expect(plan.rows[1]).toMatchObject({ speaking_ms: 10 * MIN, turns: 1, name_source: "title", descriptor: "Bible scholar" });
    expect(plan.identify).toEqual([]);
    expect(plan.usage).toHaveLength(1);
  });

  it("queues an eligible unknown guest once and marks the row identifying", async () => {
    const r = repo({ byName: {}, findProfilesByHandles: jest.fn(async () => []), loadEpisode: jest.fn(async () => ({ ...EP, title: "#2563 - Bart Ehrman", description: null })) });
    const reply = [it_({ label: "S0", candidate_key: "c1", role: "host", evidence: "I'm Joe Rogan" }), it_({ label: "S1", name: "Bart Ehrman", role: "guest", evidence: "#2563 - Bart Ehrman", descriptor: "New Testament scholar" })];
    const plan = await planEpisodeSpeakers(deps(r, gen(reply)), "e1");
    expect(plan.rows.find((x) => x.label === "S1")).toMatchObject({ resolution: "identifying", profile_id: null });
    expect(plan.identify).toEqual([{ podcast_id: "pod", name_norm: "bart ehrman", name: "Bart Ehrman", descriptor: "New Testament scholar", episode_id: "e1" }]);
  });

  it.each([
    ["not_found", { status: "done", outcome: "not_found" }, "not_found"],
    ["needs_review", { status: "done", outcome: "needs_review", identity: { person: { name: "Bart Ehrman" } } }, "needs_review"],
    ["in flight", { status: "running", outcome: null }, "identifying"],
  ])("reuses an earlier identification (%s) instead of queueing again", async (_l, state, want) => {
    const states = [{ name_norm: "bart ehrman", profile_id: null, identity: null, ...state } as IdentifyState];
    const r = repo({ states, byName: {}, findProfilesByHandles: jest.fn(async () => []), loadEpisode: jest.fn(async () => ({ ...EP, title: "#2563 - Bart Ehrman", description: null })) });
    const reply = [it_({ label: "S1", name: "Bart Ehrman", role: "guest", evidence: "#2563 - Bart Ehrman" })];
    const plan = await planEpisodeSpeakers(deps(r, gen(reply)), "e1");
    expect(plan.rows.find((x) => x.label === "S1")?.resolution).toBe(want);
    expect(plan.identify).toEqual([]);
    if (want === "needs_review") expect(plan.rows.find((x) => x.label === "S1")?.identity).toEqual({ person: { name: "Bart Ehrman" } });
  });

  it("queues a name again when its last identification failed (an outage must not drop the guest for good)", async () => {
    const states = [{ name_norm: "bart ehrman", profile_id: null, identity: null, status: "failed", outcome: null } as IdentifyState];
    const r = repo({ states, byName: {}, findProfilesByHandles: jest.fn(async () => []), loadEpisode: jest.fn(async () => ({ ...EP, title: "#2563 - Bart Ehrman", description: null })) });
    const reply = [it_({ label: "S1", name: "Bart Ehrman", role: "guest", evidence: "#2563 - Bart Ehrman" })];
    const plan = await planEpisodeSpeakers(deps(r, gen(reply)), "e1");
    expect(plan.rows.find((x) => x.label === "S1")?.resolution).toBe("identifying");
    expect(plan.identify.map((x) => x.name_norm)).toEqual(["bart ehrman"]);
  });

  it("queues a guest on a show we do not track too (a fan's Generate): every named guest is linked or identified", async () => {
    const r = repo({ byName: {}, findProfilesByHandles: jest.fn(async () => []), loadEpisode: jest.fn(async () => ({ ...EP, title: "#2563 - Bart Ehrman", description: null })) });
    const plan = await planEpisodeSpeakers(deps(r, gen([it_({ label: "S1", name: "Bart Ehrman", role: "guest", evidence: "#2563 - Bart Ehrman" })])), "e1");
    expect(plan.rows.find((x) => x.label === "S1")?.resolution).toBe("identifying");
    expect(plan.identify.map((x) => x.name_norm)).toEqual(["bart ehrman"]);
  });

  it("leaves a locked label alone, keeps its name in the map and its profile taken", async () => {
    const r = repo({ loadExistingRows: jest.fn(async () => [{ id: "r1", label: "S1", name: "Dan McClellan (admin)", profile_id: "p-dan", locked: true }]) });
    const g = gen([it_({ label: "S0", candidate_key: "c2", role: "guest", evidence: "I'm here with Dan McClellan" })]);
    const plan = await planEpisodeSpeakers(deps(r, g), "e1");
    expect(plan.rows.map((x) => x.label)).toEqual(["S0", "S2"]);
    expect(plan.rows[0]).toMatchObject({ resolution: "unmatched", profile_id: null });
    expect(plan.speakerMap.S1).toBe("Dan McClellan (admin)");
    const labelsVar = (g.mock.calls[0] as unknown as [{ variables: Record<string, string> }])[0].variables.labels;
    expect(labelsVar).not.toContain("S1");
  });

  it("an unnamed label keeps its diarization name", async () => {
    const plan = await planEpisodeSpeakers(deps(repo(), gen([])), "e1");
    expect(plan.rows[2]).toMatchObject({ label: "S2", name: "Speaker 2", name_norm: "speaker 2", resolution: "unnamed", name_source: "transcript" });
    expect(plan.speakerMap.S2).toBe("Speaker 2");
  });

  it("a failed tiebreak leaves the row ambiguous and says so", async () => {
    const dan2 = prof("p-dan2", "Dan", "McClellan");
    const warn = jest.fn();
    const g = jest.fn(async (args: { promptKey: string }) => {
      if (args.promptKey === "speakers.resolve_tiebreak") throw new Error("provider down");
      return { data: { speakers: [it_({ label: "S1", name: "Dan McClellan", role: "guest", evidence: "I'm here with Dan McClellan" })] }, usage };
    }) as unknown as Generate;
    const r = repo({
      byName: { "Dan McClellan": [dan, dan2] },
      findProfilesByHandles: jest.fn(async () => []),
      loadHosts: jest.fn(async () => [dan]),
      loadNominees: jest.fn(async () => [dan2]),
      loadPriorProfiles: jest.fn(async () => [dan2]),
      loadEpisode: jest.fn(async () => ({ ...EP, title: "Episode 9", description: null })),
    });
    const plan = await planEpisodeSpeakers(deps(r, g, { warn }), "e1");
    expect(plan.rows.find((x) => x.label === "S1")?.resolution).toBe("ambiguous");
    expect(warn).toHaveBeenCalledWith("podcast-index: tiebreak failed, leaving the row ambiguous", expect.objectContaining({ episode: "e1" }));
  });

  it("skips an episode with no segments and fails permanently on a missing episode", async () => {
    expect((await planEpisodeSpeakers(deps(repo({ loadSegments: jest.fn(async () => []) })), "e1")).skipped).toBe("no_segments");
    await expect(planEpisodeSpeakers(deps(repo({ loadEpisode: jest.fn(async () => null) })), "e1")).rejects.toBeInstanceOf(JobFailure);
  });
});
