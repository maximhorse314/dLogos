/** @jest-environment node */
const takeUpload = jest.fn();
const mintUploads = jest.fn();
jest.mock("@/services/uploads", () => ({
  UPLOAD_POLICIES: { transcriptionAudio: { folder: "transcribe" } },
  mintUploads: (...a: unknown[]) => mintUploads(...a),
  takeUpload: (...a: unknown[]) => takeUpload(...a),
}));

import { prepareTranscription, transcribeVoice } from "../transcribe";

const db = {} as never;
const realFetch = global.fetch;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.CF_ACCOUNT_ID = "acct";
  process.env.CF_API_TOKEN = "token";
  delete process.env.DEMO_MODE;
});
afterEach(() => {
  global.fetch = realFetch;
});

const codeOf = (p: Promise<unknown>) => p.then(() => "no error", (e: { code?: string }) => e.code ?? String(e));

describe("transcription (services/media)", () => {
  it("signs one audio upload for its owner", async () => {
    mintUploads.mockResolvedValue([{ path: "p", token: "t", signedUrl: "u" }]);
    expect(await prepareTranscription(db, { owner: "anon", file: { size: 10, type: "audio/webm" } })).toEqual({ path: "p", token: "t", signedUrl: "u" });
    expect(mintUploads).toHaveBeenCalledWith({ folder: "transcribe" }, { owner: "anon", files: [{ size: 10, type: "audio/webm" }] });
  });

  it("sends the take's bytes to Whisper and answers its words", async () => {
    takeUpload.mockImplementation(async (_policy, _input, consume) => consume({ bytes: new Uint8Array([1]), mime: "audio/webm" }));
    global.fetch = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ result: { text: " Get her on. ", word_count: 3 } }) })) as unknown as typeof fetch;
    expect(await transcribeVoice(db, { owner: "anon", path: "transcribe/x" })).toEqual({ text: "Get her on.", wordCount: 3 });
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe("https://api.cloudflare.com/client/v4/accounts/acct/ai/run/@cf/openai/whisper");
  });

  it("a refusal from Whisper is transcription_failed; no keys or demo mode fail closed before any upload", async () => {
    takeUpload.mockImplementation(async (_policy, _input, consume) => consume({ bytes: new Uint8Array([1]), mime: "audio/webm" }));
    global.fetch = jest.fn(async () => ({ ok: false, status: 500, json: async () => ({ errors: [{ message: "x" }] }) })) as unknown as typeof fetch;
    expect(await codeOf(transcribeVoice(db, { owner: "anon", path: "transcribe/x" }))).toBe("transcription_failed");
    delete process.env.CF_API_TOKEN;
    expect(await codeOf(prepareTranscription(db, { owner: "anon", file: { size: 10, type: "audio/webm" } }))).toBe("media_unavailable");
    process.env.CF_API_TOKEN = "token";
    process.env.DEMO_MODE = "1";
    expect(await codeOf(transcribeVoice(db, { owner: "anon", path: "transcribe/x" }))).toBe("media_unavailable");
    expect(mintUploads).not.toHaveBeenCalled();
  });
});
