import { promptRegistry, isPromptKey, type PromptKey } from "@/constants/ai_prompt_registry";
import { isAppError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import { getPrompt } from "@/services/seeding";
import {
  PromptNotFoundError,
  PromptVarError,
  UnknownPromptKeyError,
  type AiPromptRow,
  type RenderedPrompt,
} from "./types";

export function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, name: string) => {
    if (!(name in vars)) throw new PromptVarError(`Missing template variable: ${name}`);
    return vars[name];
  });
}

/** The key's active `ai_prompts` row, read through the app's prompt service (`seeding.getPrompt`). */
export async function getActivePrompt(key: PromptKey): Promise<AiPromptRow> {
  try {
    const { data } = await callService(getPrompt, { key });
    return { ...data, tools: data.tools as AiPromptRow["tools"] };
  } catch (error) {
    if (isAppError(error) && error.code === "not_found") throw new PromptNotFoundError(`No active ai_prompts row for key: ${key}`);
    throw error;
  }
}

export async function assemblePrompt(
  key: PromptKey,
  vars: Record<string, string>,
): Promise<RenderedPrompt> {
  if (!isPromptKey(key)) throw new UnknownPromptKeyError(`Unknown prompt key: ${key}`);
  for (const required of promptRegistry[key].declaredVars) {
    if (!(required in vars)) {
      throw new PromptVarError(`Missing declared variable "${required}" for ${key}`);
    }
  }
  const row = await getActivePrompt(key);
  if (!row.user_prompt) {
    throw new PromptNotFoundError(`ai_prompts row for ${key} has no user_prompt`);
  }
  return {
    system: row.system_prompt ? interpolate(row.system_prompt, vars) : undefined,
    user: interpolate(row.user_prompt, vars),
    provider: row.provider,
    model: row.model ?? undefined,
    params: row.model_params ?? {},
    tools: row.tools,
    research: promptRegistry[key].researchBrief
      ? interpolate(promptRegistry[key].researchBrief!, vars)
      : undefined,
  };
}

export { PromptNotFoundError, PromptVarError, UnknownPromptKeyError } from "./types";
