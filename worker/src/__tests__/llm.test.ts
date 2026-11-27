import { parseJsonReply, pickProvider } from "../jobs/llm";

describe("parseJsonReply", () => {
  it("parses bare JSON", () => {
    expect(parseJsonReply('{"a":1}')).toEqual({ a: 1 });
  });
  it("strips ```json fences", () => {
    expect(parseJsonReply('```json\n{"a":1}\n```')).toEqual({ a: 1 });
  });
  it("throws on empty", () => {
    expect(() => parseJsonReply("")).toThrow();
  });
});

describe("pickProvider", () => {
  it("prefers deepseek when its key is set", () => {
    expect(pickProvider({ deepseekApiKey: "x", grokApiKey: "y" }).name).toBe("deepseek");
  });
  it("falls back to grok", () => {
    expect(pickProvider({ deepseekApiKey: null, grokApiKey: "y" }).name).toBe("grok");
  });
  it("throws when no key at all", () => {
    expect(() => pickProvider({ deepseekApiKey: null, grokApiKey: null })).toThrow(/No LLM API key/);
  });
});
