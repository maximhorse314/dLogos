import { claudeSupportsSamplingParams, toAnthropicTools } from "../services/llm/providers/claude";
import { claudeMaxTokens } from "@/constants/aiModels";

describe("claudeSupportsSamplingParams", () => {
  it("returns false for modern frontier families that removed sampling params (400)", () => {
    // Opus >= 4.7, Fable 5, Mythos 5 reject temperature/top_p/top_k.
    expect(claudeSupportsSamplingParams("claude-opus-4-8")).toBe(false);
    expect(claudeSupportsSamplingParams("claude-opus-4-7")).toBe(false);
    expect(claudeSupportsSamplingParams("claude-fable-5")).toBe(false);
    expect(claudeSupportsSamplingParams("claude-mythos-5")).toBe(false);
    // Forward-looking: a future Opus major still rejects.
    expect(claudeSupportsSamplingParams("claude-opus-5-0")).toBe(false);
    // Every 5.x model rejects them, Sonnet and Haiku included.
    expect(claudeSupportsSamplingParams("claude-opus-5-5")).toBe(false);
    expect(claudeSupportsSamplingParams("claude-fable-5-1")).toBe(false);
    expect(claudeSupportsSamplingParams("claude-sonnet-5-5")).toBe(false);
    expect(claudeSupportsSamplingParams("claude-haiku-5-5")).toBe(false);
  });

  it("returns true for legacy models that still accept sampling params", () => {
    expect(claudeSupportsSamplingParams("claude-opus-4-6")).toBe(true);
    expect(claudeSupportsSamplingParams("claude-opus-4-5")).toBe(true);
    expect(claudeSupportsSamplingParams("claude-sonnet-4-5")).toBe(true);
    expect(claudeSupportsSamplingParams("claude-haiku-4-5")).toBe(true);
  });
});

describe("claudeMaxTokens", () => {
  it("floors max_tokens for 5.x models so always-on thinking has headroom", () => {
    expect(claudeMaxTokens("claude-sonnet-5-5", 1024)).toBe(16000);
    expect(claudeMaxTokens("claude-opus-5-5", undefined)).toBe(16000);
    expect(claudeMaxTokens("claude-haiku-5-5", 32000)).toBe(32000);
  });

  it("passes the requested value through for 4.x models", () => {
    expect(claudeMaxTokens("claude-opus-4-8", 1024)).toBe(1024);
    expect(claudeMaxTokens("claude-haiku-4-5", undefined)).toBe(4096);
  });
});

describe("toAnthropicTools", () => {
  it("returns undefined for empty / non-array tools (field omitted)", () => {
    expect(toAnthropicTools(undefined)).toBeUndefined();
    expect(toAnthropicTools([])).toBeUndefined();
  });

  it("translates the canonical web_search marker to the dated server tool with allowed_callers:['direct']", () => {
    // allowed_callers is required — without it the API 400s on any model that doesn't
    // support "programmatic tool calling" (confirmed live, 2026-07-23: Haiku 4.5
    // rejected the tool with that exact error). "direct" (the model calling the tool
    // itself, not via code_execution) is the only path used anywhere in this codebase.
    expect(toAnthropicTools([{ type: "web_search" }])).toEqual([
      { type: "web_search_20260209", name: "web_search", allowed_callers: ["direct"] },
    ]);
  });

  it("passes through already-native tool entries unchanged", () => {
    const native = { type: "custom", name: "x", input_schema: {} };
    expect(toAnthropicTools([native])).toEqual([native]);
  });
});
