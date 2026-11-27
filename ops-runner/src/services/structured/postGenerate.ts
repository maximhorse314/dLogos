// Work that must happen after a generation, whichever flow asked for it (admin
// review, campaign seeding). Keyed by prompt key; most keys have none.

import { CatalystsSchema } from "@/schemas/seeding";
import { type PromptKey } from "@/constants/ai_prompt_registry";
import { resolveGeneratedCatalysts, type GeneratedCatalystsContext } from "../catalysts";

export interface PostGenerateResult {
  data: unknown;
  detail?: unknown;
}

type PostGenerateFn = (data: unknown, ctx: GeneratedCatalystsContext) => Promise<PostGenerateResult>;

const POST_GENERATE: Partial<Record<PromptKey, PostGenerateFn>> = {
  // A catalyst is only worth saving if its handle is real (a fan will @-mention it).
  "nomination.catalysts": async (data, ctx) => {
    const out = await resolveGeneratedCatalysts(CatalystsSchema.parse(data), ctx);
    return { data: out.data, detail: { rejected: out.rejected } };
  },
};

export async function postGenerate(
  promptKey: PromptKey,
  data: unknown,
  ctx: GeneratedCatalystsContext,
): Promise<PostGenerateResult> {
  const fn = POST_GENERATE[promptKey];
  return fn ? fn(data, ctx) : { data };
}
