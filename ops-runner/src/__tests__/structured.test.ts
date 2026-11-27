import { z } from "zod";
import { generateStructured, StructuredOutputError } from "../services/structured";

jest.mock("../services/prompts", () => ({ assemblePrompt: jest.fn() }));
jest.mock("../services/llm", () => ({
  getLLM: jest.fn(),
  resolveProviderName: jest.requireActual("../services/llm/providerRegistry").resolveProviderName,
}));
import { assemblePrompt } from "../services/prompts";
import { getLLM } from "../services/llm";

const schema = z.object({ answer: z.string() });

function rendered() {
  return { user: "q", provider: "claude", params: {}, tools: undefined, model: "m" };
}
function provider(texts: string[]) {
  let i = 0;
  return {
    name: "claude" as const,
    generate: jest.fn(async () => ({
      text: texts[Math.min(i++, texts.length - 1)],
      usage: { tokens_in: 1, tokens_out: 1 },
      raw: {},
    })),
  };
}

describe("generateStructured", () => {
  beforeEach(() => {
    (assemblePrompt as jest.Mock).mockResolvedValue(rendered());
  });

  it("returns parsed data on first valid response", async () => {
    (getLLM as jest.Mock).mockReturnValue(provider(['{"answer":"yes"}']));
    const out = await generateStructured({ schema, promptKey: "k" as never, variables: {} });
    expect(out.data).toEqual({ answer: "yes" });
    expect(out.stats.attempts).toBe(1);
  });

  it("retries then succeeds (counts attempts)", async () => {
    const p = provider(["not json", '{"answer":"ok"}']);
    (getLLM as jest.Mock).mockReturnValue(p);
    const out = await generateStructured({ schema, promptKey: "k" as never, variables: {} });
    expect(out.data).toEqual({ answer: "ok" });
    expect(out.stats.attempts).toBe(2);
  });

  it("handles closing braces inside string values", async () => {
    (getLLM as jest.Mock).mockReturnValue(provider(['{"answer":"a}b"}']));
    const out = await generateStructured({ schema, promptKey: "k" as never, variables: {} });
    expect(out.data).toEqual({ answer: "a}b" });
  });

  it("throws StructuredOutputError after 2 failed retries (3 calls total)", async () => {
    const p = provider(["bad", "still bad", "nope", "extra"]);
    (getLLM as jest.Mock).mockReturnValue(p);
    await expect(
      generateStructured({ schema, promptKey: "k" as never, variables: {} }),
    ).rejects.toBeInstanceOf(StructuredOutputError);
    expect(p.generate).toHaveBeenCalledTimes(3); // initial + 2 retries
  });

  it("fails fast with a clear message when the provider is out of credits (no retry)", async () => {
    const p = {
      name: "claude" as const,
      generate: jest.fn(async () => {
        throw new Error("402 insufficient_quota: You exceeded your current quota");
      }),
    };
    (getLLM as jest.Mock).mockReturnValue(p);
    await expect(
      generateStructured({ schema, promptKey: "k" as never, variables: {} }),
    ).rejects.toThrow(/out of credits or quota/i); // friendly, not the raw SDK string
    expect(p.generate).toHaveBeenCalledTimes(1); // NOT retried
  });

  it("propagates an unexpected provider error without retrying", async () => {
    const p = {
      name: "claude" as const,
      generate: jest.fn(async () => {
        throw new Error("network blip");
      }),
    };
    (getLLM as jest.Mock).mockReturnValue(p);
    await expect(
      generateStructured({ schema, promptKey: "k" as never, variables: {} }),
    ).rejects.toThrow("network blip");
    expect(p.generate).toHaveBeenCalledTimes(1);
  });
});

describe("two-call grounded mode (Gemini)", () => {
  type Req = { system?: string; user: string; tools?: unknown };
  function googleRendered(overrides: Record<string, unknown> = {}) {
    return {
      user: "q",
      provider: "google",
      params: {},
      tools: [{ type: "web_search" }],
      model: "gemini-3.5-flash-lite",
      research: "who could amplify?",
      ...overrides,
    };
  }
  function scripted(results: Array<{ text: string; searches?: number }>) {
    let i = 0;
    return {
      name: "google" as const,
      generate: jest.fn(async (_req: Req) => {
        const r = results[Math.min(i++, results.length - 1)];
        return { text: r.text, usage: { tokens_in: 1, tokens_out: 1 }, raw: {}, searches: r.searches };
      }),
    };
  }

  it("researches with search on, then formats the notes with no tools", async () => {
    (assemblePrompt as jest.Mock).mockResolvedValue(googleRendered());
    const p = scripted([{ text: "notes about people", searches: 3 }, { text: '{"answer":"yes"}' }]);
    (getLLM as jest.Mock).mockReturnValue(p);

    const out = await generateStructured({ schema, promptKey: "nomination.catalysts" as never, variables: {} });

    expect(out.data).toEqual({ answer: "yes" });
    expect(out.stats.searches).toBe(3);
    const [call1, call2] = p.generate.mock.calls.map((c) => c[0]);
    expect(call1.tools).toEqual([{ type: "web_search" }]);
    expect(call1.user).toBe("who could amplify?");
    expect(call1.user).not.toMatch(/JSON Schema/);
    expect(call2.tools).toBeUndefined();
    expect(call2.user).toContain("Research notes from web search:\nnotes about people");
  });

  it("searches once even when formatting needs a retry", async () => {
    (assemblePrompt as jest.Mock).mockResolvedValue(googleRendered());
    const p = scripted([{ text: "notes", searches: 1 }, { text: "not json" }, { text: '{"answer":"ok"}' }]);
    (getLLM as jest.Mock).mockReturnValue(p);

    await generateStructured({ schema, promptKey: "nomination.catalysts" as never, variables: {} });

    const withTools = p.generate.mock.calls.filter((c) => c[0].tools !== undefined);
    expect(p.generate).toHaveBeenCalledTimes(3);
    expect(withTools).toHaveLength(1);
  });

  it("keeps one call for other providers", async () => {
    (assemblePrompt as jest.Mock).mockResolvedValue(googleRendered({ provider: "claude" }));
    const p = scripted([{ text: '{"answer":"yes"}' }]);
    (getLLM as jest.Mock).mockReturnValue(p);

    await generateStructured({ schema, promptKey: "nomination.catalysts" as never, variables: {} });

    expect(p.generate).toHaveBeenCalledTimes(1);
    expect(p.generate.mock.calls[0][0].tools).toEqual([{ type: "web_search" }]);
  });

  it("keeps one call when the prompt has no research brief", async () => {
    (assemblePrompt as jest.Mock).mockResolvedValue(googleRendered({ research: undefined }));
    const p = scripted([{ text: '{"answer":"yes"}' }]);
    (getLLM as jest.Mock).mockReturnValue(p);

    await generateStructured({ schema, promptKey: "nomination.catalysts" as never, variables: {} });

    expect(p.generate).toHaveBeenCalledTimes(1);
  });
});
