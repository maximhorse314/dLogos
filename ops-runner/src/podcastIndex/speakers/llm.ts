// ops-runner/src/podcastIndex/speakers/llm.ts
// The one LLM door speaker resolution uses: generateStructured over the
// ai_prompts registry, injected so tests never call a provider.
import type { ZodType } from "zod";
import type { PromptKey } from "@/constants/ai_prompt_registry";
import type { SpeakerSettings } from "@/schemas/podcast-index";

export interface LlmUsage {
  provider: string;
  model: string | null;
  tokensIn: number;
  tokensOut: number;
}

export type Generate = <T>(args: {
  promptKey: PromptKey;
  variables: Record<string, string>;
  schema: ZodType<T>;
}) => Promise<{ data: T; usage: LlmUsage }>;

/** Settings rates per million tokens; a price change is a settings edit (spec §4.8). */
export function llmCostUsd(usage: LlmUsage[], sp: Pick<SpeakerSettings, "llmUsdPerMTokIn" | "llmUsdPerMTokOut">): number {
  const usd = usage.reduce((sum, u) => sum + (u.tokensIn * sp.llmUsdPerMTokIn + u.tokensOut * sp.llmUsdPerMTokOut) / 1_000_000, 0);
  return Math.round(usd * 10_000) / 10_000;
}
