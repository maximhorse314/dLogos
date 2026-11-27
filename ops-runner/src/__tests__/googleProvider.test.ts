jest.mock("../config", () => ({
  config: { geminiApiKey: "gemini-test-key", googleAgentPlatformApiKey: null, llmRequestTimeoutMs: 720_000 },
}));

import { google, toGeminiBody, toGeminiTools } from "../services/llm/providers/google";

const originalFetch = global.fetch;

function okResponse(text: string, usage?: Record<string, number>) {
  return {
    ok: true,
    json: async () => ({
      candidates: [{ content: { parts: [{ text }] } }],
      ...(usage ? { usageMetadata: usage } : {}),
    }),
  };
}

describe("toGeminiTools", () => {
  it("returns undefined for empty / non-array tools (field omitted)", () => {
    expect(toGeminiTools(undefined)).toBeUndefined();
    expect(toGeminiTools([])).toBeUndefined();
  });

  it("translates the canonical web_search marker to Google Search grounding", () => {
    expect(toGeminiTools([{ type: "web_search" }])).toEqual([{ google_search: {} }]);
  });

  it("passes through already-native tool entries unchanged", () => {
    const native = { function_declarations: [{ name: "f" }] };
    expect(toGeminiTools([native])).toEqual([native]);
  });
});

describe("toGeminiBody", () => {
  it("maps system to system_instruction and user to contents", () => {
    expect(toGeminiBody({ system: "sys", user: "hi" })).toEqual({
      system_instruction: { parts: [{ text: "sys" }] },
      contents: [{ role: "user", parts: [{ text: "hi" }] }],
    });
  });

  it("omits system_instruction, tools and generationConfig when not supplied", () => {
    expect(toGeminiBody({ user: "hi" })).toEqual({
      contents: [{ role: "user", parts: [{ text: "hi" }] }],
    });
  });

  it("maps max_tokens/temperature into generationConfig", () => {
    const body = toGeminiBody({ user: "hi", params: { max_tokens: 4096, temperature: 0.4 } });
    expect(body.generationConfig).toEqual({ maxOutputTokens: 4096, temperature: 0.4 });
  });

  // timeout_ms drives AbortSignal, not the request body.
  it("does not leak timeout_ms into generationConfig", () => {
    const body = toGeminiBody({ user: "hi", params: { timeout_ms: 45_000 } });
    expect(body.generationConfig).toBeUndefined();
  });
});

describe("google provider generate", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    jest.clearAllMocks();
  });

  it("posts to the model's generateContent URL with the api-key header", async () => {
    const fetchMock = jest.fn().mockResolvedValue(okResponse("out"));
    global.fetch = fetchMock as unknown as typeof fetch;

    await google.generate({ user: "hi", model: "gemini-3.5-flash-lite" });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "x-goog-api-key": "gemini-test-key" }),
      }),
    );
  });

  it("defaults to defaultModelFor('google') when the request names no model", async () => {
    const fetchMock = jest.fn().mockResolvedValue(okResponse("out"));
    global.fetch = fetchMock as unknown as typeof fetch;

    await google.generate({ user: "hi" });

    expect(fetchMock.mock.calls[0][0]).toContain("gemini-3.5-flash-lite:generateContent");
  });

  it("joins candidate parts into text and reads usageMetadata", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "a" }, { text: "b" }] } }],
        usageMetadata: { promptTokenCount: 11, candidatesTokenCount: 22 },
      }),
    }) as unknown as typeof fetch;

    const r = await google.generate({ user: "hi" });

    expect(r.text).toBe("ab");
    expect(r.usage).toEqual({ tokens_in: 11, tokens_out: 22 });
  });

  it("reports zero usage when the response omits usageMetadata", async () => {
    global.fetch = jest.fn().mockResolvedValue(okResponse("out")) as unknown as typeof fetch;
    const r = await google.generate({ user: "hi" });
    expect(r.usage).toEqual({ tokens_in: 0, tokens_out: 0 });
  });

  it("throws with the status only — never the provider response body", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: "secret quota detail" } }),
      text: async () => "secret quota detail",
    }) as unknown as typeof fetch;

    await expect(google.generate({ user: "hi" })).rejects.toThrow("Gemini request failed: HTTP 429");
    await expect(google.generate({ user: "hi" })).rejects.not.toThrow(/secret quota detail/);
  });

  it("throws a clear error when GEMINI_API_KEY is unset", async () => {
    jest.resetModules();
    jest.doMock("../config", () => ({
      config: { geminiApiKey: null, googleAgentPlatformApiKey: null, llmRequestTimeoutMs: 720_000 },
    }));
    const { google: noKey } = await import("../services/llm/providers/google");
    await expect(noKey.generate({ user: "hi" })).rejects.toThrow(/GOOGLE_AGENT_PLATFORM_API_KEY/);
  });
});

describe("google provider endpoint + searches", () => {
  afterEach(() => {
    global.fetch = originalFetch;
    jest.resetModules();
  });

  it("uses Google Agent Platform when its key is set", async () => {
    // An earlier test imported the provider with both keys null; start from a clean registry.
    jest.resetModules();
    jest.doMock("../config", () => ({
      config: { geminiApiKey: "studio-key", googleAgentPlatformApiKey: "ap-key", llmRequestTimeoutMs: 720_000 },
    }));
    const { google: ap } = await import("../services/llm/providers/google");
    const fetchMock = jest.fn().mockResolvedValue(okResponse("out"));
    global.fetch = fetchMock as unknown as typeof fetch;

    await ap.generate({ user: "hi", model: "gemini-3.5-flash-lite" });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.5-flash-lite:generateContent",
      expect.objectContaining({ headers: expect.objectContaining({ "x-goog-api-key": "ap-key" }) }),
    );
  });

  it("reports how many Google searches the call made", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: "notes" }] }, groundingMetadata: { webSearchQueries: ["a", "b"] } }],
      }),
    }) as unknown as typeof fetch;
    const r = await google.generate({ user: "hi" });
    expect(r.searches).toBe(2);
  });
});
