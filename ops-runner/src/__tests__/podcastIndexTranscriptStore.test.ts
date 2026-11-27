// ops-runner/src/__tests__/podcastIndexTranscriptStore.test.ts
// The transcript job's doors to services/podcastIndex. The writes themselves (the versioned
// replace, the failure stamps) are pinned on PGlite: services/__tests__/pglite/podcastIndexTranscription.pglite.ts.
jest.mock("@/services/podcastIndex", () => ({
  rawTranscriptPath: (p: string, e: string, v: number) => `${p}/${e}/v${v}.json.gz`,
  TRANSCRIPTS_BUCKET: "episode-transcripts",
  storeRawTranscript: jest.fn(async () => undefined),
  replaceEpisodeTranscript: jest.fn(async () => ({ version: 2 })),
  setPipelineFailure: jest.fn(async () => undefined),
  markTranscriptFailed: jest.fn(async () => undefined),
  getTranscriptEpisode: jest.fn(),
  topNomineeNames: jest.fn(),
}));

import { AppError } from "@/lib/errors";
import {
  getTranscriptEpisode,
  markTranscriptFailed,
  replaceEpisodeTranscript,
  setPipelineFailure,
  storeRawTranscript,
  topNomineeNames,
} from "@/services/podcastIndex";
import { JobFailure } from "../podcastIndex/jobs/failure";
import { createTranscriptContextRepo } from "../podcastIndex/transcription/context";
import { createTranscriptStore, rawTranscriptPath, transcriptHash } from "../podcastIndex/transcription/store";

const seg = (i: number, text: string) => ({ idx: i, start_ms: i * 1000, end_ms: null, speaker: "Speaker 0", speaker_label: "S0", text });

beforeEach(() => jest.clearAllMocks());

describe("paths and hashes", () => {
  it("versions the raw path", () => {
    expect(rawTranscriptPath("pod", "ep", 3)).toBe("pod/ep/v3.json.gz");
  });

  it("the hash changes with the text and is stable for the same segments", () => {
    expect(transcriptHash([seg(0, "a")])).toBe(transcriptHash([seg(0, "a")]));
    expect(transcriptHash([seg(0, "a")])).not.toBe(transcriptHash([seg(0, "b")]));
    expect(transcriptHash([seg(0, "a")])).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("createTranscriptStore", () => {
  const input = { episodeId: "e", version: 2, segments: [seg(0, "hi")], source: "asr" as const, vendor: "deepgram:nova-3", hash: "h", rawPath: "p/e/v2.json.gz" };

  it("uploads the raw output through the Storage service; a refused upload is a write failure", async () => {
    await createTranscriptStore().uploadRaw("p/e/v1.json.gz", { a: 1 });
    expect(storeRawTranscript).toHaveBeenCalledWith(expect.anything(), { path: "p/e/v1.json.gz", raw: { a: 1 } });
    (storeRawTranscript as jest.Mock).mockRejectedValueOnce(new Error("storage down"));
    await expect(createTranscriptStore().uploadRaw("p/e/v1.json.gz", {})).rejects.toBeInstanceOf(JobFailure);
  });

  it("replace runs the versioned transaction; a refusal is a write failure naming only the code", async () => {
    await createTranscriptStore().replace(input);
    expect(replaceEpisodeTranscript).toHaveBeenCalledWith(expect.anything(), {
      episodeId: "e",
      version: 2,
      segments: input.segments,
      meta: { source: "asr", vendor: "deepgram:nova-3", hash: "h", rawPath: "p/e/v2.json.gz" },
    });
    (replaceEpisodeTranscript as jest.Mock).mockRejectedValueOnce(new AppError("conflict", { details: { current: 2 } }));
    const refused = createTranscriptStore().replace(input);
    await expect(refused).rejects.toBeInstanceOf(JobFailure);
    await expect(refused).rejects.toMatchObject({ code: "write_failed", message: "transcript replace refused (conflict)" });
  });

  it("setFailure stamps the code only; markFailed hands the final failure to the service", async () => {
    await createTranscriptStore().setFailure("e", "budget_exhausted");
    expect(setPipelineFailure).toHaveBeenCalledWith(expect.anything(), { episodeId: "e", code: "budget_exhausted" });
    await createTranscriptStore().markFailed("e", "no_audio");
    expect(markTranscriptFailed).toHaveBeenCalledWith(expect.anything(), { episodeId: "e", code: "no_audio" });
  });
});

describe("createTranscriptContextRepo", () => {
  it("reads the episode and the show's nominee names through the services", async () => {
    const ep = { id: "e", podcast_id: "p", title: "T", podcast_name: "Show", podcast_host: "Joe Rogan", transcript_version: 0 };
    (getTranscriptEpisode as jest.Mock).mockResolvedValueOnce(ep);
    (topNomineeNames as jest.Mock).mockResolvedValueOnce(["Michael Saylor", "Mel Gibson"]);
    const repo = createTranscriptContextRepo();
    expect(await repo.loadEpisode("e")).toEqual(ep);
    expect(getTranscriptEpisode).toHaveBeenCalledWith(expect.anything(), { episodeId: "e" });
    expect(await repo.loadNomineeNames("p")).toEqual(["Michael Saylor", "Mel Gibson"]);
    expect(topNomineeNames).toHaveBeenCalledWith(expect.anything(), { podcastId: "p" });
  });
});
