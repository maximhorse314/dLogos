import { AI_MODELS, CLAUDE_FAST_MODEL, claudeMaxTokens, modelsForProvider, defaultModelFor } from "@/constants/aiModels";
import { PROVIDER_NAMES, DEFAULT_PROVIDER } from "@/constants/providers";

describe("AI_MODELS constant", () => {
  it("defaultModelFor('claude') returns claude-sonnet-5-5", () => {
    expect(defaultModelFor("claude")).toBe("claude-sonnet-5-5");
  });

  it("defaultModelFor('openai') returns gpt-5", () => {
    expect(defaultModelFor("openai")).toBe("gpt-5");
  });

  it("defaultModelFor('grok') returns grok-4", () => {
    expect(defaultModelFor("grok")).toBe("grok-4");
  });

  it("defaultModelFor('google') returns gemini-3.5-flash-lite", () => {
    expect(defaultModelFor("google")).toBe("gemini-3.5-flash-lite");
  });

  // deepseek is DEFAULT_PROVIDER, so its default model is what a provider-less
  // prompt actually runs on — flash (the cheap tier), not pro.
  it("defaultModelFor('deepseek') returns deepseek-v4-flash", () => {
    expect(defaultModelFor("deepseek")).toBe("deepseek-v4-flash");
    expect(defaultModelFor(DEFAULT_PROVIDER)).toBe("deepseek-v4-flash");
  });

  it("does not offer the retired deepseek aliases", () => {
    const ids = AI_MODELS.deepseek.map((m) => m.id);
    expect(ids).not.toContain("deepseek-chat");
    expect(ids).not.toContain("deepseek-reasoner");
  });

  it("modelsForProvider('openai') has 3 entries including gpt-5-nano", () => {
    const models = modelsForProvider("openai");
    expect(models).toHaveLength(3);
    expect(models.some((m) => m.id === "gpt-5-nano")).toBe(true);
  });

  it("modelsForProvider('claude') offers only Sonnet 5.5 and Haiku 5.5", () => {
    const ids = modelsForProvider("claude").map((m) => m.id);
    expect(ids).toEqual(["claude-sonnet-5-5", "claude-haiku-5-5"]);
  });

  // webPeopleSearch pins this id directly; keep it selectable here too.
  it("modelsForProvider('google') includes gemini-3.5-flash-lite", () => {
    expect(modelsForProvider("google").some((m) => m.id === "gemini-3.5-flash-lite")).toBe(true);
  });

  it("every model entry has id, tier, and label fields", () => {
    for (const provider of PROVIDER_NAMES) {
      for (const model of modelsForProvider(provider)) {
        expect(typeof model.id).toBe("string");
        expect(typeof model.tier).toBe("string");
        expect(typeof model.label).toBe("string");
        expect(model.id.length).toBeGreaterThan(0);
        expect(model.tier.length).toBeGreaterThan(0);
        expect(model.label.length).toBeGreaterThan(0);
      }
    }
  });

  // The Record<ProviderName, …> typing enforces this at compile time; asserting it
  // at runtime too catches a provider added to one registry and not the other.
  it("AI_MODELS covers exactly the canonical provider set, each with >=1 model", () => {
    expect(Object.keys(AI_MODELS).sort()).toEqual([...PROVIDER_NAMES].sort());
    for (const provider of PROVIDER_NAMES) {
      expect(modelsForProvider(provider).length).toBeGreaterThanOrEqual(1);
    }
  });

  it("first claude model is the default (claude-sonnet-5-5)", () => {
    expect(AI_MODELS.claude[0].id).toBe("claude-sonnet-5-5");
  });

  it("model ids are unique across every provider", () => {
    const all = PROVIDER_NAMES.flatMap((p) => modelsForProvider(p).map((m) => m.id));
    expect(new Set(all).size).toBe(all.length);
  });

  it("CLAUDE_FAST_MODEL is a selectable claude model", () => {
    expect(AI_MODELS.claude.some((m) => m.id === CLAUDE_FAST_MODEL)).toBe(true);
  });

  it("claudeMaxTokens floors 5.x models and passes 4.x through", () => {
    expect(claudeMaxTokens("claude-sonnet-5-5", 400)).toBe(16000);
    expect(claudeMaxTokens("claude-haiku-5-5", 32000)).toBe(32000);
    expect(claudeMaxTokens("claude-haiku-4-5-20251001", 2048)).toBe(2048);
    expect(claudeMaxTokens("claude-opus-4-8", undefined)).toBe(4096);
  });
});
