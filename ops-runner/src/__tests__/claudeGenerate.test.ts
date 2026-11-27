// Verifies the Claude provider's request wiring against a mocked Anthropic SDK:
// sampling-param stripping, web_search tool translation, and the pause_turn loop.
const createMock = jest.fn();

jest.mock("@anthropic-ai/sdk", () => ({
  __esModule: true,
  default: class {
    messages = { create: createMock };
    constructor(_opts: unknown) {}
  },
}));
jest.mock("../config", () => ({
  config: { anthropicApiKey: "test-key", llmRequestTimeoutMs: 1000 },
}));

import { claude } from "../services/llm/providers/claude";

const endTurn = (text: string) => ({
  content: [{ type: "text", text }],
  stop_reason: "end_turn",
  usage: { input_tokens: 1, output_tokens: 2 },
});

beforeEach(() => createMock.mockReset());

describe("claude.generate request wiring", () => {
  it("omits temperature for opus-4-8 and translates the web_search marker", async () => {
    createMock.mockResolvedValueOnce(endTurn("hi"));
    await claude.generate({
      user: "q",
      model: "claude-opus-4-8",
      params: { temperature: 0.5, max_tokens: 100 },
      tools: [{ type: "web_search" }],
    });
    const arg = createMock.mock.calls[0][0];
    expect(arg.temperature).toBeUndefined();
    expect(arg.max_tokens).toBe(100);
    expect(arg.tools).toEqual([{ type: "web_search_20260209", name: "web_search", allowed_callers: ["direct"] }]);
  });

  it("omits temperature and floors max_tokens for sonnet-5-5", async () => {
    createMock.mockResolvedValueOnce(endTurn("hi"));
    await claude.generate({ user: "q", model: "claude-sonnet-5-5", params: { temperature: 0.5, max_tokens: 1024 } });
    const arg = createMock.mock.calls[0][0];
    expect(arg.temperature).toBeUndefined();
    expect(arg.max_tokens).toBe(16000);
  });

  it("keeps temperature for a legacy model and omits tools when none given", async () => {
    createMock.mockResolvedValueOnce(endTurn("x"));
    await claude.generate({ user: "q", model: "claude-sonnet-4-5", params: { temperature: 0.5 } });
    const arg = createMock.mock.calls[0][0];
    expect(arg.temperature).toBe(0.5);
    expect("tools" in arg).toBe(false);
  });

  it("resumes on pause_turn and returns the final text", async () => {
    createMock
      .mockResolvedValueOnce({
        content: [{ type: "server_tool_use", id: "s1", name: "web_search", input: {} }],
        stop_reason: "pause_turn",
        usage: { input_tokens: 1, output_tokens: 1 },
      })
      .mockResolvedValueOnce(endTurn("final answer"));
    const res = await claude.generate({ user: "q", model: "claude-opus-4-8", params: {} });
    expect(createMock).toHaveBeenCalledTimes(2);
    expect(res.text).toBe("final answer");
  });
});
