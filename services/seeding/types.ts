// services/seeding/types.ts
//
// The types the seeding service owns: the prompt editor's row and patch (one shape for the
// service, the hub's actions, promptClient and the SeedingModal editor).

import { z } from "zod";
import { PROVIDER_NAMES, type ProviderName } from "@/constants/providers";

export type AdminPromptRow = {
  id: string;
  key: string;
  version: number;
  is_active: boolean;
  system_prompt: string | null;
  user_prompt: string | null;
  provider: ProviderName;                 // normalized from the DB free-text column
  model: string | null;
  tools: unknown;                         // jsonb passthrough
  model_params: Record<string, unknown>;
  description: string | null;
  // Derived, read-only. null for keys not in promptRegistry (e.g. Phase-6 podcast).
  output_schema: Record<string, unknown> | null;   // JSON Schema from outputSchema
  declared_vars: string[] | null;                  // promptRegistry[key].declaredVars
};

/** The editable fields a save accepts (the modal sends system_prompt/user_prompt/provider). */
export const PromptPatchSchema = z
  .object({
    system_prompt: z.string().nullable().optional(),
    user_prompt: z.string().nullable().optional(),
    // Derived from the canonical set, so a provider added there is accepted here.
    provider: z.enum(PROVIDER_NAMES).optional(),
    model: z.string().nullable().optional(),
    model_params: z.record(z.unknown()).optional(),
    tools: z.unknown().optional(),
    description: z.string().nullable().optional(),
  })
  .strict();

export type PromptUpdateInput = z.infer<typeof PromptPatchSchema>;
