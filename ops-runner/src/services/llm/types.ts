import type { ProviderName } from "@/constants/providers";
export type LLMProviderName = ProviderName;

// Provider tools (e.g. web search) persisted on the ai_prompts row and passed
// through to the provider SDK. Shape stays loose so each provider maps it.
export type ToolConfig = Record<string, unknown> | unknown[];

export interface GenerateRequest {
  system?: string;
  user: string;
  model?: string;
  params?: Record<string, unknown>; // temperature, max_tokens, top_p, ...
  tools?: ToolConfig;
}

export interface LLMResult {
  text: string;
  usage: { tokens_in: number; tokens_out: number };
  raw: unknown;
  /** Google Search queries a grounded call issued (Gemini only); 0 means it answered from memory. */
  searches?: number;
}

export type GenerateFn = (req: GenerateRequest) => Promise<LLMResult>;

export interface LLMProvider {
  readonly name: LLMProviderName;
  generate: GenerateFn;
}

// Middleware wraps a GenerateFn with another GenerateFn.
export type Middleware = (next: GenerateFn) => GenerateFn;
