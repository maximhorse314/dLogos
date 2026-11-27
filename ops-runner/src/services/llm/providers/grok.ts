import OpenAI from "openai";
import { config } from "../../../config";
import { defaultModelFor } from "@/constants/aiModels";
import type { GenerateRequest, LLMProvider, LLMResult, ToolConfig } from "../types";

const DEFAULT_MODEL = defaultModelFor("grok");

// x.ai web/X search. The old top-level `search_parameters` ("Live Search") is
// DEPRECATED (410 "switch to the Agent Tools API"), and the OpenAI-compatible
// chat.completions `tools` array rejects search tools. Search now lives on the
// Agent Tools API (`POST /v1/responses`) via these tool entries. The OpenAI SDK
// (v6) speaks that endpoint through `client.responses.create`.
const GROK_SEARCH_TOOLS = [{ type: "web_search" }, { type: "x_search" }];

function hasWebSearch(tools: ToolConfig | undefined): boolean {
  return (
    Array.isArray(tools) &&
    tools.some((t) => (t as { type?: unknown })?.type === "web_search")
  );
}

/** True when the canonical web_search marker is set, i.e. route via /v1/responses. */
export function grokWantsSearch(tools: ToolConfig | undefined): boolean {
  return hasWebSearch(tools);
}

/** Native OpenAI chat-completions tools only (drop the generic web_search marker —
 *  it is handled via the Agent Tools API, not chat.completions). */
export function toOpenAiToolsForGrok(
  tools: ToolConfig | undefined,
): OpenAI.Chat.ChatCompletionTool[] | undefined {
  if (!Array.isArray(tools)) return undefined;
  const native = tools.filter((t) => (t as { type?: unknown })?.type !== "web_search");
  return native.length ? (native as unknown as OpenAI.Chat.ChatCompletionTool[]) : undefined;
}

let _client: OpenAI | null = null;
function client(): OpenAI {
  if (_client) return _client;
  if (!config.grokApiKey) throw new Error("GROK_API_KEY not configured");
  _client = new OpenAI({
    apiKey: config.grokApiKey,
    baseURL: config.grokBaseUrl,
    timeout: config.llmRequestTimeoutMs,
  });
  return _client;
}

// Search path: x.ai Agent Tools API. `web_search`/`x_search` are x.ai tool types
// not in the OpenAI typing, so we build the body loosely and cast. `output_text`
// and `usage.{input,output}_tokens` are OpenAI Responses-API conventions x.ai
// mirrors (it documents the OpenAI SDK against this endpoint).
async function generateWithSearch(req: GenerateRequest): Promise<LLMResult> {
  const params = {
    model: req.model ?? DEFAULT_MODEL,
    ...(req.system ? { instructions: req.system } : {}),
    input: req.user,
    tools: GROK_SEARCH_TOOLS,
    ...(req.params?.max_tokens !== undefined
      ? { max_output_tokens: Number(req.params.max_tokens) }
      : {}),
    ...(req.params?.temperature !== undefined
      ? { temperature: Number(req.params.temperature) }
      : {}),
  } as unknown as Parameters<OpenAI["responses"]["create"]>[0];

  const res = (await client().responses.create(params)) as {
    output_text?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  return {
    text: res.output_text ?? "",
    usage: {
      tokens_in: res.usage?.input_tokens ?? 0,
      tokens_out: res.usage?.output_tokens ?? 0,
    },
    raw: res,
  };
}

export const grok: LLMProvider = {
  name: "grok",
  async generate(req: GenerateRequest): Promise<LLMResult> {
    if (grokWantsSearch(req.tools)) return generateWithSearch(req);

    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];
    if (req.system) messages.push({ role: "system", content: req.system });
    messages.push({ role: "user", content: req.user });

    const tools = toOpenAiToolsForGrok(req.tools);
    const res = await client().chat.completions.create({
      model: req.model ?? DEFAULT_MODEL,
      messages,
      ...(tools ? { tools } : {}),
      ...(req.params?.temperature !== undefined
        ? { temperature: Number(req.params.temperature) }
        : {}),
      ...(req.params?.max_tokens !== undefined
        ? { max_tokens: Number(req.params.max_tokens) }
        : {}),
    });
    return {
      text: res.choices[0]?.message?.content ?? "",
      usage: {
        tokens_in: res.usage?.prompt_tokens ?? 0,
        tokens_out: res.usage?.completion_tokens ?? 0,
      },
      raw: res,
    };
  },
};
