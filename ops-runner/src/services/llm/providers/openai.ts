import OpenAI from "openai";
import { config } from "../../../config";
import { defaultModelFor } from "@/constants/aiModels";
import type { GenerateRequest, LLMProvider, LLMResult, ToolConfig } from "../types";

const DEFAULT_MODEL = defaultModelFor("openai");

/** Native OpenAI chat-completions tools only. The canonical `web_search` marker
 *  (used by the Claude/grok providers) is not a valid chat-completions tool, so
 *  drop it here to avoid a 400 if a row ever routes to OpenAI. */
export function toOpenAiTools(
  tools: ToolConfig | undefined,
): OpenAI.Chat.ChatCompletionTool[] | undefined {
  if (!Array.isArray(tools)) return undefined;
  const native = tools.filter((t) => (t as { type?: unknown })?.type !== "web_search");
  return native.length ? (native as unknown as OpenAI.Chat.ChatCompletionTool[]) : undefined;
}

let _client: OpenAI | null = null;
function client(): OpenAI {
  if (_client) return _client;
  if (!config.openaiApiKey) throw new Error("OPENAI_API_KEY not configured");
  _client = new OpenAI({ apiKey: config.openaiApiKey, timeout: config.llmRequestTimeoutMs });
  return _client;
}

export const openai: LLMProvider = {
  name: "openai",
  async generate(req: GenerateRequest): Promise<LLMResult> {
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];
    if (req.system) messages.push({ role: "system", content: req.system });
    messages.push({ role: "user", content: req.user });

    const tools = toOpenAiTools(req.tools);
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
