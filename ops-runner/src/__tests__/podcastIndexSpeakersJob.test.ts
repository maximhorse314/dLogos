// ops-runner/src/__tests__/podcastIndexSpeakersJob.test.ts
import type { EpisodeJobRow } from "../podcastIndex/jobs/repo";
import { createSpeakersHandler, runSpeakers, type SpeakersJobDeps } from "../podcastIndex/jobs/speakersJob";
import type { EpisodeSpeakerPlan } from "../podcastIndex/speakers/plan";
import { indexSettings, speakerSettings } from "./helpers/indexSettings";

const NOW = new Date("2026-10-15T10:00:00Z");
const job = (payload: unknown, over: Partial<EpisodeJobRow> = {}): EpisodeJobRow => ({
  id: "j1", episode_id: "e1", job_type: "speakers", attempts: 1, priority: 80, payload, created_at: "2026-10-15T09:00:00Z", ...over,
});
const PLAN: EpisodeSpeakerPlan = {
  episodeId: "e1", podcastId: "pod",
  rows: [{ label: "S0", name: "Joe Rogan", name_norm: "joe rogan", role: "host", speaking_ms: 1, turns: 1, first_spoken_ms: 0, name_source: "transcript", profile_id: "p-joe", resolution: "resolved", resolution_method: "host_registry", confidence: 0.95, candidates: null, evidence: "I'm Joe Rogan", descriptor: null, identity: null }],
  speakerMap: { S0: "Joe Rogan" },
  identify: [{ podcast_id: "pod", name_norm: "bart ehrman", name: "Bart Ehrman", descriptor: null, episode_id: "e1" }],
  usage: [{ provider: "claude", model: "claude-haiku-4-5", tokensIn: 10_000, tokensOut: 1_000 }],
  skipped: null,
};

function deps(
  over: Omit<Partial<SpeakersJobDeps>, "plan"> & { settings?: ReturnType<typeof indexSettings>; plan?: EpisodeSpeakerPlan } = {},
) {
  const { settings, plan, ...rest } = over;
  const d: SpeakersJobDeps = {
    getSettings: async () => settings ?? indexSettings(),
    plan: jest.fn(async () => plan ?? PLAN),
    writer: { writeEpisode: jest.fn(async () => undefined), enqueueIdentify: jest.fn(async () => undefined) },
    spend: { record: jest.fn(async () => undefined) },
    now: () => NOW,
    ...rest,
  };
  return d;
}

describe("runSpeakers", () => {
  it("writes the plan, queues identification on the job's lane, records the LLM cost and completes for the service handoff", async () => {
    const d = deps();
    expect(await runSpeakers(d, job({ lane: "on_demand", mode: "full" }))).toEqual({ kind: "done" });
    expect(d.writer.writeEpisode).toHaveBeenCalledWith(PLAN);
    expect(d.writer.enqueueIdentify).toHaveBeenCalledWith(PLAN.identify, "on_demand");
    expect(d.spend.record).toHaveBeenCalledWith({ lane: "on_demand", vendor: "claude", operation: "speakers", units: 11_000, unit: "tokens", cost_usd: 0.015, episode_id: "e1" });
  });

  it("an episode with no transcript segments writes nothing and completes", async () => {
    const d = deps({ plan: { ...PLAN, rows: [], identify: [], usage: [], skipped: "no_segments" } });
    await runSpeakers(d, job({ lane: "on_demand", mode: "full" }));
    expect(d.writer.writeEpisode).not.toHaveBeenCalled();
    expect(d.spend.record).not.toHaveBeenCalled();
  });

  it("a failed spend record does not fail the job", async () => {
    const d = deps();
    (d.spend.record as jest.Mock).mockRejectedValueOnce(new Error("db"));
    expect(await runSpeakers(d, job({ lane: "on_demand", mode: "full" }))).toEqual({ kind: "done" });
  });

  it("waits while speakers is off for the lane, without planning", async () => {
    const d = deps({ settings: { ...indexSettings({ enabled: false }), speakers: speakerSettings() } });
    const out = await runSpeakers(d, job({ lane: "realtime", mode: "transcript_only" }));
    expect(out).toEqual({ kind: "postpone", until: new Date(NOW.getTime() + 3_600_000), reason: "lane_disabled" });
    expect(d.plan).not.toHaveBeenCalled();
  });
});

describe("createSpeakersHandler", () => {
  it("claims only while speakers is on, up to its concurrency", () => {
    const h = createSpeakersHandler(deps());
    expect(h.type).toBe("speakers");
    expect(h.slots(indexSettings())).toBe(2);
    expect(h.slots({ ...indexSettings(), speakers: undefined })).toBe(0);
  });
});
