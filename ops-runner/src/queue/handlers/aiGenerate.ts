import { promptRegistry, type PromptKey } from "@/constants/ai_prompt_registry";
import { generateStructured, StructuredOutputError } from "../../services/structured";
import type { GenerateStructuredArgs } from "../../services/structured";
import { runDebugGenerate } from "../../services/structured/debugGenerate";
import { postGenerate } from "../../services/structured/postGenerate";
import { hydrateVariables, type SeedContext } from "../../campaigns/seeding/hydrateVariables";
import type { JobOutcome } from "../defineBackgroundJob";
import type { LLMProviderName } from "../../services/llm/types";
import type { ZodType } from "zod";

export interface AiGeneratePayload {
  jobId: string;
  promptKey: string;
  context: SeedContext;
  providerOverride?: LLMProviderName;
  // Non-production only: when set, skip the LLM and return predictable dummy data
  // after a simulated 5–30s delay (gated upstream by the app_configs debug flag).
  debug?: boolean;
}

export async function runAiGenerateWork(payload: AiGeneratePayload): Promise<JobOutcome> {
  const { promptKey, context, providerOverride, debug } = payload;
  // DEBUG short-circuit: emulate a slow generation + dummy data, no LLM call —
  // hydration never runs (nothing to ground against real DB rows in debug mode).
  if (debug) return runDebugGenerate(promptKey as PromptKey);
  try {
    const { outputSchema } = promptRegistry[promptKey as PromptKey];
    const variables = await hydrateVariables(promptKey as PromptKey, context);
    const out = await generateStructured({
      schema: outputSchema as unknown as ZodType<unknown>,
      promptKey: promptKey as PromptKey,
      variables,
      providerOverride,
    } as GenerateStructuredArgs<unknown>);
    const post = await postGenerate(promptKey as PromptKey, out.data, context);
    return {
      result: post.data,
      stats: post.detail ? { ...out.stats, postGenerate: post.detail } : out.stats,
    };
  } catch (err) {
    if (err instanceof StructuredOutputError) return { error: err.message, result: err.rawOutput };
    throw err;
  }
}
