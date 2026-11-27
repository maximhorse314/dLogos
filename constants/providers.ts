// constants/providers.ts
// Single source of truth for LLM provider names, shared by the Next app and the
// ops-runner worker (imported via ops-runner/src/shared.ts). Zero dependencies so
// it stays import-clean for the shared contract boundary.

export const PROVIDER_NAMES = ['claude', 'grok', 'openai', 'google', 'deepseek'] as const;
export type ProviderName = (typeof PROVIDER_NAMES)[number];

// The provider used when an ai_prompts row names none. The column is free text
// and NOT NULL, so "no provider" arrives as '' (see the COALESCE in
// 20260616180000_create_ai_prompt_version_fn.sql) — providerOrDefault() below
// turns that into this. Every seeded row already carries an explicit provider, so
// this only affects blank rows and prompts newly authored from the seeding modal.
export const DEFAULT_PROVIDER: ProviderName = 'deepseek';

// Admin-facing labels. The seeding modal's provider dropdown is built from
// PROVIDER_NAMES + this map, so a provider added above appears in the UI without
// touching the component.
export const PROVIDER_LABELS: Record<ProviderName, string> = {
  claude: 'Claude',
  grok: 'Grok',
  openai: 'OpenAI',
  google: 'Google',
  deepseek: 'DeepSeek',
};

// Model-family + company-name aliases → canonical ProviderName.
const PROVIDER_ALIASES: Record<string, ProviderName> = {
  claude: 'claude',
  anthropic: 'claude',
  grok: 'grok',
  xai: 'grok',
  openai: 'openai',
  gpt: 'openai',
  google: 'google',
  gemini: 'google',
  deepseek: 'deepseek',
};

// Pure lookup guard. Returns null for an unknown name; callers decide whether to
// throw (generation must fail loud) or fall back (display).
export function normalizeProviderName(raw: string): ProviderName | null {
  return PROVIDER_ALIASES[(raw ?? '').trim().toLowerCase()] ?? null;
}

/**
 * Same lookup, except a blank/missing provider resolves to DEFAULT_PROVIDER
 * rather than null. A non-blank but UNKNOWN name still returns null, so a typo'd
 * provider fails loud instead of silently generating on the house default.
 */
export function providerOrDefault(raw: string | null | undefined): ProviderName | null {
  const name = (raw ?? '').trim();
  if (!name) return DEFAULT_PROVIDER;
  return normalizeProviderName(name);
}
