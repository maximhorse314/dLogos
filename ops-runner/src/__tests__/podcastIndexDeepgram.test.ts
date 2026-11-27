// ops-runner/src/__tests__/podcastIndexDeepgram.test.ts
import { JobFailure } from "../podcastIndex/jobs/failure";
import { listenUrl, mapDeepgramResponse, transcribeAudio, MAX_KEYTERMS, type PostFile } from "../podcastIndex/transcription/deepgram";

const body = {
  metadata: { duration: 125.5 },
  results: {
    channels: [
      {
        alternatives: [
          {
            paragraphs: {
              paragraphs: [
                { start: 0, end: 4.2, speaker: 0, sentences: [{ text: "Welcome back." }, { text: "Today Mel is here." }] },
                { start: 4.2, end: 5, speaker: 1, sentences: [{ text: "  " }] },
                { start: 5, end: 9.9, speaker: 1, sentences: [{ text: "Glad to be here." }] },
              ],
            },
          },
        ],
      },
    ],
  },
};

describe("listenUrl", () => {
  it("asks for diarized paragraphs and utterances and sends one keyterm param per name, capped", () => {
    const url = new URL(listenUrl("nova-3", Array.from({ length: 60 }, (_, i) => `Name ${i}`)));
    expect(url.origin + url.pathname).toBe("https://api.deepgram.com/v1/listen");
    for (const k of ["diarize", "smart_format", "paragraphs", "utterances"]) expect(url.searchParams.get(k)).toBe("true");
    expect(url.searchParams.get("model")).toBe("nova-3");
    expect(url.searchParams.getAll("keyterm")).toHaveLength(MAX_KEYTERMS);
  });
});

describe("mapDeepgramResponse", () => {
  it("maps paragraphs to stored segments, drops empty text, re-indexes, reads the duration", () => {
    const r = mapDeepgramResponse(body);
    expect(r.durationSeconds).toBe(125.5);
    expect(r.raw).toBe(body);
    expect(r.segments).toEqual([
      { idx: 0, start_ms: 0, end_ms: 4200, speaker: "Speaker 0", speaker_label: "S0", text: "Welcome back. Today Mel is here." },
      { idx: 1, start_ms: 5000, end_ms: 9900, speaker: "Speaker 1", speaker_label: "S1", text: "Glad to be here." },
    ]);
  });

  it("an unexpected shape is a vendor failure", () => {
    expect(() => mapDeepgramResponse({ results: {} })).toThrow(JobFailure);
  });
});

describe("transcribeAudio", () => {
  const audio = { path: "/tmp/x", bytes: 10, contentType: "audio/mpeg", cleanup: async () => undefined };

  it("posts the file with the token and returns the mapped result", async () => {
    const post: PostFile = jest.fn(async () => ({ status: 200, body: JSON.stringify(body) }));
    const r = await transcribeAudio(audio, { apiKey: "k", model: "nova-3", keyterms: ["Mel Gibson"], postFileImpl: post });
    expect(r.segments).toHaveLength(2);
    const [url, file, headers] = (post as jest.Mock).mock.calls[0];
    expect(new URL(url).searchParams.getAll("keyterm")).toEqual(["Mel Gibson"]);
    expect(file).toBe(audio);
    expect(headers).toEqual({ Authorization: "Token k" });
  });

  it("stops a request that outlives its whole-request deadline, retryably", async () => {
    const hang: PostFile = (_u, _f, _h, o) =>
      new Promise((_resolve, reject) => o.signal?.addEventListener("abort", () => reject(o.signal?.reason)));
    const err = await transcribeAudio(audio, { apiKey: "k", model: "nova-3", keyterms: [], postFileImpl: hang, deadlineMs: 50 }).catch((e) => e);
    expect(err).toBeInstanceOf(JobFailure);
    expect(err).toMatchObject({ code: "vendor_failed", permanent: false });
  }, 5_000);

  it("a 5xx retries; a 400 is permanent; neither stores the vendor body", async () => {
    const e503 = await transcribeAudio(audio, { apiKey: "k", model: "nova-3", keyterms: [], postFileImpl: async () => ({ status: 503, body: "secret-ish body" }) }).catch((e) => e);
    expect(e503).toMatchObject({ code: "vendor_failed", permanent: false, message: "deepgram HTTP 503" });
    const e400 = await transcribeAudio(audio, { apiKey: "k", model: "nova-3", keyterms: [], postFileImpl: async () => ({ status: 400, body: "{}" }) }).catch((e) => e);
    expect(e400).toMatchObject({ code: "vendor_failed", permanent: true });
  });
});
