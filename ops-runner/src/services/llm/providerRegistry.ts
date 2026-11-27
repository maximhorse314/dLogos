import { withMiddleware, withLogging, withTiming } from "./middleware";
import type { LLMProvider, LLMProviderName, Middleware } from "./types";
import { providerOrDefault } from "@/constants/providers";

const providers = new Map<LLMProviderName, LLMProvider>();
const defaultMiddleware: Middleware[] = [withTiming, withLogging];

export function registerProvider(provider: LLMProvider): void {
  providers.set(provider.name, provider);
}

export function unregisterProvider(name: LLMProviderName): void {
  providers.delete(name);
}

// Map either code-side names (claude/gpt/grok) or the ai_prompts column convention
// (anthropic/openai/xai/gemini) to the canonical LLMProviderName.
//
// A BLANK provider resolves to DEFAULT_PROVIDER (deepseek) — ai_prompts.provider is
// free text and NOT NULL, so a row that names no provider stores ''. An unknown
// non-blank name still throws, so a typo fails loud instead of quietly generating
// on the house default.
export function resolveProviderName(raw: string): LLMProviderName {
  const name = providerOrDefault(raw);
  if (!name) throw new Error(`Unknown LLM provider name: ${raw}`);
  return name;
}

export function getLLM(name: LLMProviderName): LLMProvider {
  const provider = providers.get(name);
  if (!provider) {
    throw new Error(`LLM provider not available: ${name}`);
  }
  return {
    name: provider.name,
    generate: withMiddleware(provider.generate, defaultMiddleware),
  };
}
