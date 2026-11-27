import type { ZodType } from "zod";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { zodToJsonSchema } = require("zod-to-json-schema") as {
  zodToJsonSchema: (schema: unknown) => unknown;
};
import { assemblePrompt } from "../prompts";
import type { PromptKey } from "@/constants/ai_prompt_registry";
import { getLLM, resolveProviderName } from "../llm";
import type { LLMProviderName, LLMResult } from "../llm/types";
import { isOutOfCreditsError, OUT_OF_CREDITS_MESSAGE } from "./creditErrors";
import { errorMessage } from "../../errorMessage";

const MAX_RETRIES = 2;

export class StructuredOutputError extends Error {
  constructor(message: string, public readonly rawOutput: string) {
    super(message);
  }
}

export interface GenerateStructuredArgs<T> {
  schema: ZodType<T>;
  promptKey: PromptKey;
  variables: Record<string, string>;
  providerOverride?: LLMProviderName;
}

export interface GenerateStructuredResult<T> {
  data: T;
  renderedPrompt: { system?: string; user: string };
  stats: {
    provider: string;
    model?: string;
    tokens_in: number;
    tokens_out: number;
    elapsed_ms?: number;
    attempts: number;
    /** Google searches the grounded research call made (two-call mode only). */
    searches?: number;
  };
}

/**
 * The grounded first call's system prompt. Deliberately short: a longer prompt,
 * notably one describing an output format, stops Gemini calling google_search at
 * all (measured 2026-08-18; see the app's services/webPeopleSearch/provider.ts).
 */
export const RESEARCH_SYSTEM_PROMPT = `You research real people and organizations using Google Search.
Search first, then report what you found as plain notes.
Only report what the search results support.`;

function hasWebSearch(tools: unknown): boolean {
  return Array.isArray(tools) && tools.some((t) => (t as { type?: unknown } | null)?.type === "web_search");
}

// Pull the first balanced JSON object/array out of a text blob.
// String-aware: braces/brackets inside JSON string values are ignored.
function extractJson(text: string): string | null {
  const start = text.search(/[[{]/);
  if (start === -1) return null;
  const open = text[start];
  const close = open === "{" ? "}" : "]";
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

export async function generateStructured<T>(
  args: GenerateStructuredArgs<T>,
): Promise<GenerateStructuredResult<T>> {
  const { schema, promptKey, variables, providerOverride } = args;
  const rendered = await assemblePrompt(promptKey, variables);
  const providerName = resolveProviderName(providerOverride ?? rendered.provider);
  const llm = getLLM(providerName);

  // Two calls when Gemini must search: grounding and an output spec cannot share a
  // request. Research runs ONCE here; the retry loop below only repeats the cheap
  // formatting call, so a malformed reply never pays for a second search.
  const twoCall = providerName === "google" && Boolean(rendered.research) && hasWebSearch(rendered.tools);
  let notes = "";
  let searches: number | undefined;
  let researchTokensIn = 0;
  let researchTokensOut = 0;
  if (twoCall) {
    let research: LLMResult;
    try {
      research = await llm.generate({
        system: RESEARCH_SYSTEM_PROMPT,
        user: rendered.research!,
        model: rendered.model,
        params: rendered.params,
        tools: rendered.tools,
      });
    } catch (err) {
      if (isOutOfCreditsError(err)) throw new Error(OUT_OF_CREDITS_MESSAGE);
      throw err;
    }
    notes = research.text;
    searches = research.searches ?? 0;
    researchTokensIn = research.usage.tokens_in;
    researchTokensOut = research.usage.tokens_out;
  }
  const promptUser = twoCall ? `${rendered.user}\n\nResearch notes from web search:\n${notes}` : rendered.user;

  const jsonShape = JSON.stringify(zodToJsonSchema(schema));
  const baseUser =
    `${promptUser}\n\nRespond with ONLY a JSON value matching this JSON Schema ` +
    `(no prose, no code fences):\n${jsonShape}`;

  let user = baseUser;
  let lastRaw = "";
  let lastErr = "";

  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    let result: LLMResult & { elapsed_ms?: number };
    try {
      result = await llm.generate({
        system: rendered.system,
        user,
        model: rendered.model,
        params: rendered.params,
        tools: twoCall ? undefined : rendered.tools,
      });
    } catch (err) {
      // An out-of-credits / quota / billing failure is NOT transient — fail fast
      // with a clear message rather than retrying (which wastes time and, with
      // partial credit, money). Any other provider error also propagates here
      // (we never retried provider throws); we just give credit errors a clean
      // user-facing message instead of a raw SDK string.
      if (isOutOfCreditsError(err)) throw new Error(OUT_OF_CREDITS_MESSAGE);
      throw err;
    }
    lastRaw = result.text;
    const json = extractJson(result.text);
    if (json) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch (e) {
        lastErr = `JSON parse error: ${errorMessage(e)}`;
        user = `${baseUser}\n\nYour previous reply was not valid JSON: ${lastErr}. Try again.`;
        continue;
      }
      const check = schema.safeParse(parsed);
      if (check.success) {
        return {
          data: check.data,
          renderedPrompt: { system: rendered.system, user: rendered.user },
          stats: {
            provider: providerName,
            model: rendered.model,
            tokens_in: result.usage.tokens_in + researchTokensIn,
            tokens_out: result.usage.tokens_out + researchTokensOut,
            elapsed_ms: result.elapsed_ms,
            attempts: attempt,
            ...(searches !== undefined ? { searches } : {}),
          },
        };
      }
      lastErr = check.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } else {
      lastErr = "No JSON found in the response.";
    }
    user = `${baseUser}\n\nYour previous reply failed validation: ${lastErr}. Return corrected JSON.`;
  }

  throw new StructuredOutputError(
    `Structured output failed after ${MAX_RETRIES + 1} attempts: ${lastErr}`,
    lastRaw,
  );
}
