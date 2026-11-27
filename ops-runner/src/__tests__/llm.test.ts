import {
  registerProvider,
  unregisterProvider,
  getLLM,
  resolveProviderName,
} from "../services/llm/providerRegistry";
import type { LLMProvider, LLMResult } from "../services/llm/types";

const fakeResult: LLMResult = { text: "ok", usage: { tokens_in: 2, tokens_out: 3 }, raw: {} };

function fakeProvider(name: LLMProvider["name"]): LLMProvider {
  return { name, generate: async () => fakeResult };
}

describe("provider registry", () => {
  afterEach(() => {
    (["claude", "openai", "grok", "google", "deepseek"] as const).forEach(unregisterProvider);
  });

  it("registers and returns a middleware-wrapped provider", async () => {
    registerProvider(fakeProvider("claude"));
    const llm = getLLM("claude");
    expect(llm.name).toBe("claude");
    const r = (await llm.generate({ user: "hi" })) as LLMResult & { elapsed_ms?: number };
    expect(r.text).toBe("ok");
    expect(typeof r.elapsed_ms).toBe("number"); // timing middleware applied
  });

  it("throws a clear error for an unregistered provider", () => {
    expect(() => getLLM("grok")).toThrow("LLM provider not available: grok");
  });

  it("unregister removes a provider", () => {
    registerProvider(fakeProvider("openai"));
    unregisterProvider("openai");
    expect(() => getLLM("openai")).toThrow("LLM provider not available: openai");
  });
});

describe("resolveProviderName", () => {
  it("maps code names and ai_prompts column names to canonical", () => {
    expect(resolveProviderName("claude")).toBe("claude");
    expect(resolveProviderName("anthropic")).toBe("claude");
    expect(resolveProviderName("gpt")).toBe("openai");
    expect(resolveProviderName("openai")).toBe("openai");
    expect(resolveProviderName("grok")).toBe("grok");
    expect(resolveProviderName("xai")).toBe("grok");
    expect(resolveProviderName("google")).toBe("google");
    expect(resolveProviderName("gemini")).toBe("google");
    expect(resolveProviderName("deepseek")).toBe("deepseek");
  });
  // ai_prompts.provider is free text and NOT NULL, so "no provider" arrives as ''.
  it("falls back to deepseek when the prompt names no provider", () => {
    expect(resolveProviderName("")).toBe("deepseek");
    expect(resolveProviderName("   ")).toBe("deepseek");
  });
  it("throws on an unknown provider name rather than using the default", () => {
    expect(() => resolveProviderName("bogus")).toThrow("Unknown LLM provider name: bogus");
  });
});
