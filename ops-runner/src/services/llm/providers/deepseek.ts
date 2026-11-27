import OpenAI from "openai";
import { config } from "../../../config";
import { defaultModelFor } from "@/constants/aiModels";
import type { GenerateRequest, LLMProvider, LLMResult, ToolConfig } from "../types";

const DEFAULT_MODEL = defaultModelFor("deepseek");

/** DeepSeek speaks the OpenAI chat-completions dialect but has no server-side
 *  search tool, so the canonical `web_search` marker is dropped rather than sent
 *  (it would 400). Native function-calling defs pass through unchanged. Mirrors
 *  toOpenAiTools in providers/openai.ts. */
export function toDeepseekTools(
  tools: ToolConfig | undefined,
): OpenAI.Chat.ChatCompletionTool[] | undefined {
  if (!Array.isArray(tools)) return undefined;
  const native = tools.filter((t) => (t as { type?: unknown })?.type !== "web_search");
  return native.length ? (native as unknown as OpenAI.Chat.ChatCompletionTool[]) : undefined;
}

let _client: OpenAI | null = null;
function client(): OpenAI {
  if (_client) return _client;
  if (!config.deepseekApiKey) throw new Error("DEEPSEEK_API_KEY not configured");
  _client = new OpenAI({
    apiKey: config.deepseekApiKey,
    baseURL: config.deepseekBaseUrl,
    timeout: config.llmRequestTimeoutMs,
  });
  return _client;
}

export const deepseek: LLMProvider = {
  name: "deepseek",
  async generate(req: GenerateRequest): Promise<LLMResult> {
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];
    if (req.system) messages.push({ role: "system", content: req.system });
    messages.push({ role: "user", content: req.user });

    const tools = toDeepseekTools(req.tools);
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
