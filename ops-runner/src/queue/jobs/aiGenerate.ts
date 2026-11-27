import { defineBackgroundJob } from "../defineBackgroundJob";
import { config } from "../../config";
import { runAiGenerateWork, type AiGeneratePayload } from "../handlers/aiGenerate";
import type { LLMProviderName } from "../../services/llm/types";
import type { SeedContext } from "../../campaigns/seeding/hydrateVariables";

export interface AiGenerateBody {
  promptKey: string;
  // Identifying context only — NOT pre-hydrated variables. The handler hydrates
  // the prompt's declared variables itself, right before calling the LLM, via
  // campaigns/seeding/hydrateVariables (single-sourced for both the admin-UI
  // generate flow and campaign-activate's native seeding leg — see docs/features/seeding/playbook.md
  // "Adding a new seeding section").
  context: SeedContext;
  providerOverride?: LLMProviderName;
  // Non-production debug flag: forwarded into the payload so the handler returns
  // dummy data instead of calling the LLM. The default toPayload spreads the body
  // ({ jobId, ...body }), so this rides along automatically.
  debug?: boolean;
}

export const aiGenerateJob = defineBackgroundJob<AiGenerateBody, AiGeneratePayload>({
  type: "ai-generate",
  concurrency: config.queueConcurrency,
  work: runAiGenerateWork,
});
