// Gemini via the native generateContent REST surface. Not the OpenAI-compat
// endpoint: that layer does not expose Google Search grounding, which is the whole
// point of the canonical `web_search` marker for this provider.
//
// This is the ONE Gemini call path in ops-runner — services/webPeopleSearch calls
// it through getLLM("google") with its own pinned model, exactly as its anthropic
// branch goes through getLLM("claude").

import { config } from "../../../config";
import { defaultModelFor } from "@/constants/aiModels";
import type { GenerateRequest, LLMProvider, LLMResult, ToolConfig } from "../types";

const DEFAULT_MODEL = defaultModelFor("google");
const AI_STUDIO_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const AGENT_PLATFORM_BASE = "https://aiplatform.googleapis.com/v1/publishers/google/models";

/** Which Google surface serves Gemini: Agent Platform when its key is set, else AI Studio. */
export function geminiEndpoint(model: string): { url: string; key: string } | null {
  if (config.googleAgentPlatformApiKey) {
    return { url: `${AGENT_PLATFORM_BASE}/${model}:generateContent`, key: config.googleAgentPlatformApiKey };
  }
  if (config.geminiApiKey) {
    return { url: `${AI_STUDIO_BASE}/${model}:generateContent`, key: config.geminiApiKey };
  }
  return null;
}

/**
 * Translate the canonical `ai_prompts.tools` config into Gemini tool defs: the
 * provider-agnostic `{ "type": "web_search" }` marker becomes Google Search
 * grounding. Already-native entries pass through so a row can carry a
 * Gemini-specific tool. Returns undefined when there are none, so we omit the field.
 */
export function toGeminiTools(tools: ToolConfig | undefined): unknown[] | undefined {
  if (!Array.isArray(tools) || tools.length === 0) return undefined;
  return tools.map((t) =>
    (t as { type?: unknown })?.type === "web_search" ? { google_search: {} } : t,
  );
}

/** The request body, split out so tests can assert the mapping without a live call. */
export function toGeminiBody(req: GenerateRequest): Record<string, unknown> {
  const tools = toGeminiTools(req.tools);
  const generationConfig: Record<string, number> = {};
  if (req.params?.max_tokens !== undefined) {
    generationConfig.maxOutputTokens = Number(req.params.max_tokens);
  }
  if (req.params?.temperature !== undefined) {
    generationConfig.temperature = Number(req.params.temperature);
  }
  return {
    ...(req.system ? { system_instruction: { parts: [{ text: req.system }] } } : {}),
    contents: [{ role: "user", parts: [{ text: req.user }] }],
    ...(tools ? { tools } : {}),
    ...(Object.keys(generationConfig).length ? { generationConfig } : {}),
  };
}

type GeminiResponse = {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    groundingMetadata?: { webSearchQueries?: string[] };
  }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
};

export const google: LLMProvider = {
  name: "google",
  async generate(req: GenerateRequest): Promise<LLMResult> {
    const model = req.model ?? DEFAULT_MODEL;
    const endpoint = geminiEndpoint(model);
    if (!endpoint) throw new Error("Gemini not configured: set GOOGLE_AGENT_PLATFORM_API_KEY");
    const timeoutMs = Number(req.params?.timeout_ms ?? config.llmRequestTimeoutMs);

    const res = await fetch(endpoint.url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": endpoint.key },
      body: JSON.stringify(toGeminiBody(req)),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      // Status only — never forward the provider body, it reaches our logs and,
      // via background_jobs.error, the admin client.
      throw new Error(`Gemini request failed: HTTP ${res.status}`);
    }
    const body = (await res.json()) as GeminiResponse;
    const candidate = body.candidates?.[0];
    return {
      text: (candidate?.content?.parts ?? []).map((p) => p.text ?? "").join(""),
      usage: {
        tokens_in: body.usageMetadata?.promptTokenCount ?? 0,
        tokens_out: body.usageMetadata?.candidatesTokenCount ?? 0,
      },
      searches: candidate?.groundingMetadata?.webSearchQueries?.length ?? 0,
      raw: body,
    };
  },
};
