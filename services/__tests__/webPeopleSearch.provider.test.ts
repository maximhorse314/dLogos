/** The gemini path is TWO calls on purpose: a grounded research call, then an
 *  ungrounded formatting call. Collapsing them back into one silently stops the
 *  model searching (measured 2026-08-18: a request carrying the output spec
 *  issues zero google_search queries), and the feature degrades to answering
 *  from training data with no visible failure. These tests are the guard. */
import { callProvider } from "@/services/webPeopleSearch/provider";

const OLD_ENV = process.env.GEMINI_API_KEY;
beforeAll(() => { process.env.GEMINI_API_KEY = "test-key"; });
afterAll(() => { process.env.GEMINI_API_KEY = OLD_ENV; });

function reply(text: string, searchQueries?: string[]) {
  return {
    ok: true,
    json: async () => ({
      candidates: [{
        content: { parts: [{ text }] },
        ...(searchQueries ? { groundingMetadata: { webSearchQueries: searchQueries } } : {}),
      }],
      usageMetadata: { promptTokenCount: 500, candidatesTokenCount: 200 },
    }),
  };
}

const PEOPLE_JSON = JSON.stringify({
  people: [{ name: "Sam Altman", headline: "CEO of OpenAI", profiles: [] }],
});

describe("callProvider(gemini)", () => {
  it("researches with grounding, then formats without it", async () => {
    const fetchMock = jest.fn()
      .mockResolvedValueOnce(reply("Sam Altman, CEO of OpenAI. https://x.com/sama", ["sam altman"]))
      .mockResolvedValueOnce(reply(PEOPLE_JSON));
    global.fetch = fetchMock as unknown as typeof fetch;

    const { people, meta } = await callProvider("sam altman", "gemini");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const first = JSON.parse(fetchMock.mock.calls[0][1].body);
    const second = JSON.parse(fetchMock.mock.calls[1][1].body);

    // Call 1 must carry the search tool...
    expect(first.tools).toEqual([{ google_search: {} }]);
    // ...and must NOT carry the output spec, which is what suppresses the tool.
    expect(first.system_instruction.parts[0].text).not.toContain("Output ONLY a JSON object");
    // Call 2 formats, and must not pay for grounding a second time.
    expect(second.tools).toBeUndefined();
    expect(second.contents[0].parts[0].text).toContain("Research notes from web search:");

    expect(people).toHaveLength(1);
    expect(meta.model).toBe("gemini-3.5-flash-lite");
    // Billable grounded searches come from the provider, never inferred.
    expect(meta.searchQueries).toBe(1);
    expect(meta.tokensIn).toBe(1000);  // both calls
    expect(meta.tokensOut).toBe(400);
  });

  it("reports zero grounded searches when the model did not search", async () => {
    global.fetch = jest.fn()
      .mockResolvedValueOnce(reply("nothing found"))
      .mockResolvedValueOnce(reply(PEOPLE_JSON)) as unknown as typeof fetch;

    const { meta } = await callProvider("sam altman", "gemini");
    expect(meta.searchQueries).toBe(0);
  });

  it("never forwards the provider body on failure", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false, status: 429, json: async () => ({ error: { message: "credits depleted" } }),
    }) as unknown as typeof fetch;

    await expect(callProvider("sam altman", "gemini")).rejects.toThrow("HTTP 429");
    await expect(callProvider("sam altman", "gemini")).rejects.not.toThrow(/credits depleted/);
  });
});

/** Which Google surface the gemini provider calls. The AI Studio key ran out of
 *  prepaid credit (every call HTTP 402), so Agent Platform must win whenever its
 *  key is present; pinning the URL + key pairing stops a later edit sending the
 *  new key to the old host (or the reverse), which fails with a bare 4xx. */
describe("callProvider(gemini) endpoint", () => {
  const OLD_AP = process.env.GOOGLE_AGENT_PLATFORM_API_KEY;
  afterEach(() => {
    if (OLD_AP === undefined) delete process.env.GOOGLE_AGENT_PLATFORM_API_KEY;
    else process.env.GOOGLE_AGENT_PLATFORM_API_KEY = OLD_AP;
    process.env.GEMINI_API_KEY = "test-key";
  });

  function mockTwoCalls() {
    const fetchMock = jest.fn()
      .mockResolvedValueOnce(reply("notes", ["q"]))
      .mockResolvedValueOnce(reply(PEOPLE_JSON));
    global.fetch = fetchMock as unknown as typeof fetch;
    return fetchMock;
  }

  it("uses Agent Platform with its own key when that key is set", async () => {
    process.env.GOOGLE_AGENT_PLATFORM_API_KEY = "ap-key";
    const fetchMock = mockTwoCalls();
    await callProvider("sam altman", "gemini");
    for (const [url, init] of fetchMock.mock.calls) {
      expect(url).toBe(
        "https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-3.5-flash-lite:generateContent",
      );
      expect(init.headers["x-goog-api-key"]).toBe("ap-key");
    }
  });

  it("falls back to AI Studio with the Gemini key when Agent Platform is not configured", async () => {
    delete process.env.GOOGLE_AGENT_PLATFORM_API_KEY;
    const fetchMock = mockTwoCalls();
    await callProvider("sam altman", "gemini");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("generativelanguage.googleapis.com");
    expect(init.headers["x-goog-api-key"]).toBe("test-key");
  });

  it("reports not-configured when neither key is set", async () => {
    delete process.env.GOOGLE_AGENT_PLATFORM_API_KEY;
    delete process.env.GEMINI_API_KEY;
    global.fetch = jest.fn() as unknown as typeof fetch;
    await expect(callProvider("sam altman", "gemini")).rejects.toMatchObject({ code: "web_people_search_not_configured", details: { key: "GOOGLE_AGENT_PLATFORM_API_KEY" } });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
