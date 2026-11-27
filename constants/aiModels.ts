// constants/aiModels.ts
// Single source of truth for active LLM model ids, shared by the Next app and
// the ops-runner worker (imported via ops-runner/src/shared.ts). Zero
// dependencies so it satisfies the shared-contract rule (only zod allowed, but
// this needs nothing at all).
//
// Array order: newest/most-capable FIRST so defaultModelFor() returns the right
// default without any additional sorting. `deepseek` and `google` deliberately
// break that rule to default to a cheaper tier — see their comments.

import type { ProviderName } from "./providers";

/** Provider identity is owned by constants/providers.ts (one canonical set, one
 *  alias map). This alias keeps the existing model-selector call sites reading
 *  naturally; the Record below is keyed by it, so a provider added there without
 *  models here is a type error. */
export type Provider = ProviderName;

export interface ModelEntry {
  id: string;
  tier: string;
  label: string;
}

export const AI_MODELS: Record<Provider, ModelEntry[]> = {
  claude: [
    // Claude 5 series (the 4.x options were retired from the picker 2026-10-13;
    // rows that still pin a 4.x id keep running on it). Sonnet 5.5 is the
    // default for every claude caller; Opus/Fable are deliberately not offered.
    { id: "claude-sonnet-5-5", tier: "sonnet", label: "Claude Sonnet 5.5" },
    { id: "claude-haiku-5-5",  tier: "haiku",  label: "Claude Haiku 5.5" },
  ],
  openai: [
    // Three active GPT-5 tiers (largest → smallest)
    { id: "gpt-5",      tier: "large", label: "GPT-5" },
    { id: "gpt-5-mini", tier: "mid",   label: "GPT-5 mini" },
    { id: "gpt-5-nano", tier: "small", label: "GPT-5 nano" },
  ],
  grok: [
    // Single confirmed active model from the codebase + xAI SDK usage.
    // Additional tier variants (e.g. grok-4-mini) are not confirmed in the
    // codebase or installed SDK; add them here when verified.
    { id: "grok-4", tier: "large", label: "Grok 4" },
  ],
  google: [
    // Gemini text models that are GA (confirmed against the live ListModels
    // response for our own key, 2026-08-13). The 2.5 family is still served but
    // a generation behind — left out until someone needs it.
    //
    // NOTE: flash-lite is listed FIRST on purpose, breaking the most-capable-first
    // rule above (same deliberate exception deepseek makes, for the same reason).
    // A google-provider prompt that leaves `model` blank inherits this entry, and
    // measured 2026-08-17, 3.5 Flash-Lite is $0.30/$2.50 per 1M in/out against
    // 3.7 Flash's $0.75/$3.75 — and 3.7's introductory rate DOUBLES to $1.50/$7.50
    // on 2027-01-01, so the gap widens to 5x/5x. Google Search grounding is a flat
    // $14/1k requests on every 3.x tier, so paying for a bigger model buys nothing
    // on the grounded path. Pick a Flash tier explicitly when a prompt needs it.
    //
    // There is NO 3.6 or 3.7 Flash-Lite — 3.5 is the newest of that tier, which is
    // also why webPeopleSearch pins it directly rather than tracking this list.
    { id: "gemini-3.5-flash-lite", tier: "flash-lite", label: "Gemini 3.5 Flash-Lite" },
    { id: "gemini-3.7-flash",      tier: "flash",      label: "Gemini 3.7 Flash" },
    { id: "gemini-3.6-flash",      tier: "flash",      label: "Gemini 3.6 Flash" },
    { id: "gemini-3.5-flash",      tier: "flash",      label: "Gemini 3.5 Flash" },
    { id: "gemini-3.1-flash-lite", tier: "flash-lite", label: "Gemini 3.1 Flash-Lite" },
  ],
  deepseek: [
    // NOTE: flash is listed FIRST on purpose, breaking the most-capable-first rule
    // above. DeepSeek is DEFAULT_PROVIDER (constants/providers.ts), so this entry
    // is what every provider-less prompt lands on — v4-flash is 3x cheaper
    // ($0.14/$0.28 vs $0.435/$0.87 per 1M in/out) at the same 1M context, which is
    // the right default for a fallback. Pick Pro explicitly when a prompt needs it.
    //
    // The legacy `deepseek-chat` / `deepseek-reasoner` aliases were retired
    // 2026-07-24 and now 400 — do not add them back.
    { id: "deepseek-v4-flash", tier: "flash", label: "DeepSeek V4 Flash" },
    { id: "deepseek-v4-pro",   tier: "pro",   label: "DeepSeek V4 Pro" },
  ],
};

/** The Claude model for latency-sensitive calls a user waits on (Spin research,
 *  social-feed drafts): Haiku 5.5 thinks far less than Sonnet 5.5. */
export const CLAUDE_FAST_MODEL = "claude-haiku-5-5";

/** All models for a provider, newest/most-capable first. */
export function modelsForProvider(p: Provider): ModelEntry[] {
  return AI_MODELS[p];
}

/** The default model id for a provider (the first entry). */
export function defaultModelFor(p: Provider): string {
  return AI_MODELS[p][0].id;
}

// Claude 5.x models think by default (Opus 5.5 / Fable can't turn it off), and
// thinking tokens count against max_tokens. Budgets sized for answer-only 4.x
// calls (the ai_prompts rows' 512–2048, a 400-token tweet) truncate on 5.x.
// max_tokens is a cap, not a charge — floor it for 5.x so thinking has headroom.
const CLAUDE_THINKING_MIN_MAX_TOKENS = 16000;

/** The max_tokens to send for a Claude model, given what the caller asked for. */
export function claudeMaxTokens(model: string, requested: unknown): number {
  const n = Number(requested ?? 4096);
  const major = model.toLowerCase().match(/^claude-[a-z]+-(\d+)/);
  return major && Number(major[1]) >= 5 ? Math.max(n, CLAUDE_THINKING_MIN_MAX_TOKENS) : n;
}
