const create = jest.fn();

jest.mock("openai", () => {
  const Ctor = jest.fn().mockImplementation(() => ({
    chat: { completions: { create } },
  }));
  return { __esModule: true, default: Ctor };
});
jest.mock("../config", () => ({
  config: {
    deepseekApiKey: "ds-test-key",
    deepseekBaseUrl: "https://api.deepseek.com",
    llmRequestTimeoutMs: 720_000,
  },
}));

import OpenAI from "openai";
import { deepseek, toDeepseekTools } from "../services/llm/providers/deepseek";

function okCompletion(content: string) {
  return {
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 7, completion_tokens: 9 },
  };
}

describe("toDeepseekTools", () => {
  it("returns undefined for empty / non-array tools (field omitted)", () => {
    expect(toDeepseekTools(undefined)).toBeUndefined();
    expect(toDeepseekTools([])).toBeUndefined();
  });

  // DeepSeek has no server-side search tool; sending the marker would 400.
  it("drops the canonical web_search marker", () => {
    expect(toDeepseekTools([{ type: "web_search" }])).toBeUndefined();
  });

  it("passes through native function-calling defs, dropping only web_search", () => {
    const native = { type: "function", function: { name: "f" } };
    expect(toDeepseekTools([{ type: "web_search" }, native])).toEqual([native]);
  });
});

describe("deepseek provider generate", () => {
  beforeEach(() => {
    create.mockReset();
    create.mockResolvedValue(okCompletion("out"));
    (OpenAI as unknown as jest.Mock).mockClear();
  });

  it("is registered under the canonical name", () => {
    expect(deepseek.name).toBe("deepseek");
  });

  it("points the OpenAI SDK at the DeepSeek base URL with the configured key", async () => {
    await deepseek.generate({ user: "hi" });
    expect(OpenAI as unknown as jest.Mock).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "ds-test-key", baseURL: "https://api.deepseek.com" }),
    );
  });

  it("defaults to defaultModelFor('deepseek') — the cheap flash tier", async () => {
    await deepseek.generate({ user: "hi" });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ model: "deepseek-v4-flash" }),
    );
  });

  it("honors an explicit model", async () => {
    await deepseek.generate({ user: "hi", model: "deepseek-v4-pro" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ model: "deepseek-v4-pro" }));
  });

  it("sends system as a system message ahead of the user message", async () => {
    await deepseek.generate({ system: "sys", user: "hi" });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        messages: [
          { role: "system", content: "sys" },
          { role: "user", content: "hi" },
        ],
      }),
    );
  });

  it("omits sampling params that were not supplied", async () => {
    await deepseek.generate({ user: "hi" });
    const body = create.mock.calls[0][0];
    expect(body).not.toHaveProperty("temperature");
    expect(body).not.toHaveProperty("max_tokens");
    expect(body).not.toHaveProperty("tools");
  });

  it("forwards temperature and max_tokens when supplied", async () => {
    await deepseek.generate({ user: "hi", params: { temperature: 0.2, max_tokens: 1024 } });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ temperature: 0.2, max_tokens: 1024 }),
    );
  });

  it("returns the message text and token usage", async () => {
    const r = await deepseek.generate({ user: "hi" });
    expect(r.text).toBe("out");
    expect(r.usage).toEqual({ tokens_in: 7, tokens_out: 9 });
  });

  it("returns empty text when the completion has no content", async () => {
    create.mockResolvedValue({ choices: [], usage: undefined });
    const r = await deepseek.generate({ user: "hi" });
    expect(r.text).toBe("");
    expect(r.usage).toEqual({ tokens_in: 0, tokens_out: 0 });
  });
});
