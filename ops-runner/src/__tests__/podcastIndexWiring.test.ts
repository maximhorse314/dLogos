// ops-runner/src/__tests__/podcastIndexWiring.test.ts
jest.mock("../services/structured", () => ({
  generateStructured: jest.fn(async () => ({
    data: { speakers: [] },
    renderedPrompt: { user: "" },
    stats: { provider: "claude", model: "claude-haiku-4-5", tokens_in: 120, tokens_out: 30, attempts: 1 },
  })),
}));
import { SpeakerNamingSchema } from "@/schemas/podcast-index";
import { INDEX_JOB_TYPES, STUCK_JOB_MINUTES } from "../podcastIndex/jobs/wiring";
import { realGenerate } from "../podcastIndex/speakers/wiring";
import { DOWNLOAD_DEADLINE_MS } from "../podcastIndex/transcription/audio";
import { DEEPGRAM_DEADLINE_MS } from "../podcastIndex/transcription/deepgram";

describe("index job wiring", () => {
  it("never reaps a transcript job that can still be running: the stuck cutoff outlasts download + Deepgram deadlines with margin", () => {
    // A reaped job that is still running in memory gets claimed again and
    // transcribed twice, in parallel, and both runs pay.
    const margin = 5 * 60_000;
    expect(STUCK_JOB_MINUTES * 60_000).toBeGreaterThan(DOWNLOAD_DEADLINE_MS + DEEPGRAM_DEADLINE_MS + margin);
  });
});

describe("speakers wiring", () => {
  it("the index process claims and reaps speakers jobs as well as transcripts", () => {
    expect(INDEX_JOB_TYPES).toEqual(["transcript", "speakers"]);
  });

  it("maps generateStructured's stats to LLM usage", async () => {
    const out = await realGenerate({ promptKey: "episode.speakers", variables: {}, schema: SpeakerNamingSchema });
    expect(out.usage).toEqual({ provider: "claude", model: "claude-haiku-4-5", tokensIn: 120, tokensOut: 30 });
  });
});
