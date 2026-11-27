import { grokWantsSearch, toOpenAiToolsForGrok } from "../services/llm/providers/grok";
import { toOpenAiTools } from "../services/llm/providers/openai";

describe("grok web-search routing", () => {
  it("routes via the Agent Tools API when the web_search marker is present", () => {
    expect(grokWantsSearch([{ type: "web_search" }])).toBe(true);
  });

  it("does not route to search without the marker", () => {
    expect(grokWantsSearch([])).toBe(false);
    expect(grokWantsSearch(undefined)).toBe(false);
    expect(grokWantsSearch([{ type: "custom", name: "f" }])).toBe(false);
  });

  it("drops the web_search marker from the OpenAI-shaped tools array", () => {
    expect(toOpenAiToolsForGrok([{ type: "web_search" }])).toBeUndefined();
    const native = { type: "function", function: { name: "f" } };
    expect(toOpenAiToolsForGrok([{ type: "web_search" }, native])).toEqual([native]);
  });
});

describe("openai tool translation", () => {
  it("drops the generic web_search marker (not a valid chat-completions tool)", () => {
    expect(toOpenAiTools([{ type: "web_search" }])).toBeUndefined();
    expect(toOpenAiTools(undefined)).toBeUndefined();
  });

  it("passes through native tools", () => {
    const native = { type: "function", function: { name: "f" } };
    expect(toOpenAiTools([native])).toEqual([native]);
  });
});
