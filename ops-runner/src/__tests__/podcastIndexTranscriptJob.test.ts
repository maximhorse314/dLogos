// ops-runner/src/__tests__/podcastIndexTranscriptJob.test.ts
import { JobFailure } from "../podcastIndex/jobs/failure";
import type { EpisodeJobRow } from "../podcastIndex/jobs/repo";
import { createTranscriptHandler, runTranscript, type TranscriptJobDeps } from "../podcastIndex/jobs/transcriptJob";
import { indexSettings } from "./helpers/indexSettings";

const NOW = new Date("2026-10-13T10:00:00Z");
const EP = {
  id: "ep1", podcast_id: "pod1", title: "#2201 - Mel Gibson", description: "Joe sits down with Mel Gibson.",
  audio_url: "https://cdn.example/a.mp3" as string | null, transcript_url: null as string | null, transcript_mime: null as string | null,
  transcript_version: 2, transcript_status: "queued" as string | null, transcribed_at: null as string | null,
  podcast_name: "JRE", podcast_host: "Joe Rogan",
};
const VTT_WITH_SPEAKERS = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nJoe Rogan: Welcome back.\n\n00:00:02.000 --> 00:00:04.000\nMel Gibson: Thanks.\n";
const VTT_NO_SPEAKERS = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nWelcome back.\n";
const DG = {
  segments: [{ idx: 0, start_ms: 0, end_ms: 1000, speaker: "Speaker 0", speaker_label: "S0", text: "hello" }],
  durationSeconds: 3600,
  raw: { from: "deepgram" },
};

function deps(over: Partial<TranscriptJobDeps> & { settings?: ReturnType<typeof indexSettings>; ep?: typeof EP | null; spent?: number } = {}) {
  const events: string[] = [];
  const cleanup = jest.fn(async () => void events.push("cleanup"));
  const d: TranscriptJobDeps = {
    getSettings: async () => over.settings ?? indexSettings(),
    context: {
      loadEpisode: jest.fn(async () => (over.ep === undefined ? EP : over.ep)),
      loadNomineeNames: jest.fn(async () => ["Michael Saylor"]),
    },
    spend: {
      spentTodayUsd: jest.fn(async () => over.spent ?? 0),
      record: jest.fn(async (row) => void events.push(`spend:${row.vendor}:${row.cost_usd}`)),
      countToday: jest.fn(async () => 0),
    },
    store: {
      uploadRaw: jest.fn(async (p) => void events.push(`raw:${p}`)),
      replace: jest.fn(async (i) => void events.push(`replace:${i.source}:${i.vendor}:v${i.version}`)),
      setFailure: jest.fn(async (_e, c) => void events.push(`setFailure:${c}`)),
      markFailed: jest.fn(async (_e, c) => void events.push(`markFailed:${c}`)),
    },
    fetchText: jest.fn(async () => null),
    downloadAudio: jest.fn(async () => (events.push("download"), { path: "/tmp/a", bytes: 1, contentType: "audio/mpeg", cleanup })),
    transcribe: jest.fn(async () => (events.push("transcribe"), DG)),
    deepgramConfigured: true,
    now: () => NOW,
    ...over,
  };
  return { d, events, cleanup };
}

const job = (payload: unknown = { lane: "realtime", mode: "transcript_only" }, attempts = 1): EpisodeJobRow => ({
  id: "j1", episode_id: "ep1", job_type: "transcript", attempts, priority: 100, payload, created_at: "2026-10-13T09:00:00Z",
});
const sig = () => new AbortController().signal;

describe("runTranscript", () => {
  it("postpones an hour when the job's lane is off", async () => {
    const { d, events } = deps({ settings: indexSettings({ enabled: false }) });
    const out = await runTranscript(d, job(), sig());
    expect(out).toEqual({ kind: "postpone", until: new Date("2026-10-13T11:00:00Z"), reason: "lane_disabled" });
    expect(d.spend.spentTodayUsd).not.toHaveBeenCalled();
    expect(events).toEqual([]);
  });

  it("at the lane's cap: postpones to UTC midnight, marks budget_exhausted, downloads nothing", async () => {
    const { d, events } = deps({ spent: 16 });
    expect(await runTranscript(d, job(), sig())).toEqual({ kind: "postpone", until: new Date("2026-10-14T00:00:00Z"), reason: "budget_exhausted" });
    expect(events).toEqual(["setFailure:budget_exhausted"]);
    expect(d.spend.spentTodayUsd).toHaveBeenCalledWith("realtime");
  });

  it("uses a diarized feed transcript and never downloads audio", async () => {
    const { d, events } = deps({ ep: { ...EP, transcript_url: "https://t.example/a.vtt", transcript_mime: "text/vtt" }, fetchText: jest.fn(async () => VTT_WITH_SPEAKERS) });
    expect(await runTranscript(d, job(), sig())).toEqual({ kind: "done" });
    expect(events).toEqual([
      "spend:feed:0",
      "raw:pod1/ep1/v3.json.gz",
      "replace:rss:feed:v3",
    ]);
  });

  it("falls through to Deepgram when the feed transcript has no speakers or is unreachable", async () => {
    for (const fetchText of [jest.fn(async () => VTT_NO_SPEAKERS), jest.fn(async () => null)]) {
      const { d, events } = deps({ ep: { ...EP, transcript_url: "https://t.example/a.vtt", transcript_mime: "text/vtt" }, fetchText });
      await runTranscript(d, job(), sig());
      expect(events).toContain("transcribe");
    }
  });

  it("transcribes with keyterms, records spend before writing, and cleans up the audio", async () => {
    const { d, events, cleanup } = deps();
    expect(await runTranscript(d, job(), sig())).toEqual({ kind: "done" });
    expect(d.transcribe).toHaveBeenCalledWith(expect.anything(), { model: "nova-3", keyterms: ["Joe Rogan", "Michael Saylor", "Mel Gibson"], signal: expect.anything() });
    expect(events).toEqual([
      "download",
      "transcribe",
      "cleanup",
      "spend:deepgram:0.336",
      "raw:pod1/ep1/v3.json.gz",
      "replace:asr:deepgram:nova-3:v3",
    ]);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it("sends no keyterms when the setting is off and charges the base rate", async () => {
    const { d, events } = deps({ settings: indexSettings({ keyterms: false }) });
    await runTranscript(d, job(), sig());
    expect((d.transcribe as jest.Mock).mock.calls[0][1].keyterms).toEqual([]);
    expect(events).toContain("spend:deepgram:0.258");
  });

  it("removes the audio even when Deepgram fails, and writes nothing", async () => {
    const { d, events, cleanup } = deps({ transcribe: jest.fn(async () => { throw new JobFailure("vendor_failed", "deepgram HTTP 503"); }) });
    await expect(runTranscript(d, job(), sig())).rejects.toMatchObject({ code: "vendor_failed" });
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(events.some((e) => e.startsWith("replace") || e.startsWith("spend"))).toBe(false);
  });

  it("no audio and no usable feed transcript fails permanently", async () => {
    const { d } = deps({ ep: { ...EP, audio_url: null } });
    await expect(runTranscript(d, job(), sig())).rejects.toMatchObject({ code: "no_audio", permanent: true });
  });

  it("a missing Deepgram key fails permanently", async () => {
    const { d } = deps({ deepgramConfigured: false });
    await expect(runTranscript(d, job(), sig())).rejects.toMatchObject({ code: "vendor_unconfigured", permanent: true });
  });

  it("a job from an older app build (no payload) runs on_demand and asks for the breakdown", async () => {
    const { d, events } = deps();
    await runTranscript(d, job(null), sig());
    expect(d.spend.spentTodayUsd).toHaveBeenCalledWith("on_demand");
    expect(events[events.length - 1]).toBe("replace:asr:deepgram:nova-3:v3");
  });
});

describe("createTranscriptHandler", () => {
  it("a retry whose earlier attempt already wrote the transcript completes without paying again", async () => {
    // An earlier attempt transcribed and replaced, then failed during completion
    // or was hard-killed: the retry must not download or transcribe.
    const { d, events } = deps({ ep: { ...EP, transcript_status: "ready", transcribed_at: "2026-10-13T09:40:00Z", transcript_version: 3 } });
    expect(await runTranscript(d, job(undefined, 2), sig())).toEqual({ kind: "done" });
    expect(events).toEqual([]);
    expect(d.spend.spentTodayUsd).not.toHaveBeenCalled();
  });

  it("re-transcribes when the ready transcript predates the job", async () => {
    const { d, events } = deps({ ep: { ...EP, transcript_status: "ready", transcribed_at: "2026-10-12T09:00:00Z" } });
    expect(await runTranscript(d, job(), sig())).toEqual({ kind: "done" });
    expect(events).toContain("transcribe");
  });

  it("claims only with transcription on, and records the failure code on final failure", async () => {
    const { d, events } = deps();
    const h = createTranscriptHandler(d);
    expect(h.slots(indexSettings({ concurrency: 3 }))).toBe(3);
    expect(h.slots({ ...indexSettings(), transcription: undefined })).toBe(0);
    await h.onFinalFailure!(job(), new JobFailure("download_failed", "audio HTTP 403", true));
    await h.onFinalFailure!(job(), new Error("boom"));
    expect(events).toEqual(["markFailed:download_failed", "markFailed:vendor_failed"]);
  });
});
