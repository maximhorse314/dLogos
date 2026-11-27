import Anthropic from "@anthropic-ai/sdk";
import { config } from "../../../config";
import { claudeMaxTokens, defaultModelFor } from "@/constants/aiModels";
import type { GenerateRequest, LLMProvider, LLMResult, ToolConfig } from "../types";

const DEFAULT_MODEL = defaultModelFor("claude");
// Anthropic server-side web search tool. The dated variant with dynamic filtering.
// allowed_callers must be set explicitly: without it, the API 400s on any model that
// doesn't support "programmatic tool calling" (confirmed live, 2026-07-23 — Haiku 4.5
// rejected with "does not support programmatic tool calling... explicitly set
// allowed_callers=['direct']"). "direct" is the normal model-calls-the-tool path (no
// code_execution combo is used anywhere in this codebase), so this is safe for every
// model/caller here and unlocks cheaper tiers (Haiku) for web-search-only calls.
const WEB_SEARCH_TOOL = { type: "web_search_20260209", name: "web_search", allowed_callers: ["direct"] };
// Cap on server-tool continuation rounds (pause_turn) before we give up.
const MAX_PAUSE_TURNS = 5;

/** Major generation of a Claude model id ("claude-sonnet-5-5" → 5), or null. */
function claudeMajor(model: string): number | null {
  const m = model.toLowerCase().match(/^claude-[a-z]+-(\d+)/);
  return m ? Number(m[1]) : null;
}

/**
 * Whether a Claude model accepts sampling params (temperature/top_p/top_k).
 *
 * The modern families REMOVED them — Opus >= 4.7, and every 5.x model (Fable,
 * Mythos, Opus, Sonnet, Haiku) — so sending `temperature` returns a 400. Older
 * models (Opus <= 4.6, Sonnet 4.x, Haiku 4.x) still accept them.
 * `ai_prompts.model_params` rows carry `temperature` (valid for the openai/grok
 * providers); we drop it here for the Claude models that reject it rather than
 * mutate the shared prompt rows. Steer modern Claude via the prompt instead.
 */
export function claudeSupportsSamplingParams(model: string): boolean {
  const m = model.toLowerCase();
  if (m.includes("fable") || m.includes("mythos")) return false;
  if ((claudeMajor(m) ?? 0) >= 5) return false;
  const opus = m.match(/opus-(\d+)-(\d+)/);
  if (opus) {
    const major = Number(opus[1]);
    const minor = Number(opus[2]);
    if (major > 4 || (major === 4 && minor >= 7)) return false;
  }
  return true;
}

/**
 * Translate the canonical `ai_prompts.tools` config into Anthropic tool defs.
 *
 * The rows store a provider-agnostic marker `{ "type": "web_search" }` (one
 * canonical concept; each provider maps it to its own shape — see grok's
 * `search_parameters`). Here that marker becomes the dated Anthropic web-search
 * server tool. Any already-native entry is passed through unchanged so a row can
 * still carry a provider-specific tool if it ever needs to. Returns undefined
 * when there are no tools, so we omit the field entirely.
 */
export function toAnthropicTools(tools: ToolConfig | undefined): Anthropic.Tool[] | undefined {
  if (!Array.isArray(tools) || tools.length === 0) return undefined;
  const mapped = tools.map((t) => {
    const type = (t as { type?: unknown })?.type;
    if (type === "web_search") return WEB_SEARCH_TOOL;
    return t;
  });
  return mapped as unknown as Anthropic.Tool[];
}

let _client: Anthropic | null = null;
function client(): Anthropic {
  if (_client) return _client;
  if (!config.anthropicApiKey) throw new Error("ANTHROPIC_API_KEY not configured");
  _client = new Anthropic({
    apiKey: config.anthropicApiKey,
    timeout: config.llmRequestTimeoutMs,
  });
  return _client;
}

function textOf(content: Anthropic.ContentBlock[]): string {
  return content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

export const claude: LLMProvider = {
  name: "claude",
  async generate(req: GenerateRequest): Promise<LLMResult> {
    const model = req.model ?? DEFAULT_MODEL;
    const tools = toAnthropicTools(req.tools);

    const baseParams = {
      model,
      max_tokens: claudeMaxTokens(model, req.params?.max_tokens),
      system: req.system,
      ...(tools ? { tools } : {}),
      ...(req.params?.temperature !== undefined && claudeSupportsSamplingParams(model)
        ? { temperature: Number(req.params.temperature) }
        : {}),
    };

    // Server-side tools (web search) may return stop_reason "pause_turn" when the
    // search loop hits its internal limit. Re-send the accumulated turns to let
    // it resume until it ends naturally. Without tools this loop runs exactly once.
    const messages: Anthropic.MessageParam[] = [{ role: "user", content: req.user }];
    let res = await client().messages.create({ ...baseParams, messages });
    let guard = 0;
    while (res.stop_reason === "pause_turn" && guard < MAX_PAUSE_TURNS) {
      messages.push({ role: "assistant", content: res.content });
      res = await client().messages.create({ ...baseParams, messages });
      guard += 1;
    }

    return {
      text: textOf(res.content),
      usage: { tokens_in: res.usage.input_tokens, tokens_out: res.usage.output_tokens },
      raw: res,
    };
  },
};
