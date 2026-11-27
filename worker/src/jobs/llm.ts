/**
 * Provider-switchable JSON LLM client. DeepSeek is the primary provider;
 * Grok-4 remains as fallback so the worker keeps running if only the old
 * key is configured. Same contract as the old grokJson().
 */
import { config } from "../config";

export interface ProviderKeys {
  deepseekApiKey: string | null;
  grokApiKey: string | null;
}

export interface Provider {
  name: "deepseek" | "grok";
  url: string;
  model: string;
  key: string;
  /** DeepSeek supports OpenAI-style JSON mode; Grok-4 does not need it. */
  jsonMode: boolean;
}

export function pickProvider(keys: ProviderKeys): Provider {
  if (keys.deepseekApiKey) {
    return {
      name: "deepseek",
      url: "https://api.deepseek.com/v1/chat/completions",
      model: "deepseek-chat",
      key: keys.deepseekApiKey,
      jsonMode: true,
    };
  }
  if (keys.grokApiKey) {
    return {
      name: "grok",
      url: "https://api.x.ai/v1/chat/completions",
      model: "grok-4",
      key: keys.grokApiKey,
      jsonMode: false,
    };
  }
  throw new Error("No LLM API key configured (set DEEPSEEK_API_KEY or GROK_API_KEY)");
}

export function activeProvider(): Provider {
  return pickProvider({ deepseekApiKey: config.deepseekApiKey, grokApiKey: config.grokApiKey });
}

export function parseJsonReply(raw: string): unknown {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) throw new Error("Empty LLM response");
  const jsonStr = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(jsonStr);
}

export async function llmJson(prompt: string): Promise<unknown> {
  const provider = activeProvider();
  const res = await fetch(provider.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${provider.key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: provider.model,
      messages: [{ role: "user", content: prompt }],
      ...(provider.jsonMode ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`${provider.name} ${res.status}: ${errText.slice(0, 300)}`);
  }
  const body = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  return parseJsonReply(body.choices?.[0]?.message?.content ?? "");
}
