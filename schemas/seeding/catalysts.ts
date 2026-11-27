import { z } from "zod";

// Output of the nomination "Key Catalysts" section. `social_url`/`image_url`
// allow empty strings (the model returns "" when it can't verify one), so
// they are length-bounded strings rather than .url().
export const CatalystItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  comment: z.string().trim().min(1).max(1000),
  descriptor: z.string().trim().max(100).default(""),
  social_url: z.string().trim().max(500).default(""),
  image_url: z.string().trim().max(500).default(""),
  // Which kind of catalyst this is — the model tags every item regardless of
  // which kinds were actually requested (see catalyst_kind_instruction in
  // hydrateVariables.ts), so downstream code always has this even if a future
  // caller stops passing an explicit kinds filter. Defaults to "person" since
  // that's the only kind requested by default (campaigns/seeding's
  // RunCampaignSeedingInput.catalystKinds).
  type: z.enum(["person", "org"]).default("person"),
  // The X handle as the model found it (bare, "@x" or a profile URL). ops-runner's
  // resolution normalizes and checks it; "" when the model gave none.
  x_handle: z.string().trim().max(60).default(""),
  // Set only by ops-runner's resolution (services/catalysts), never trusted from the
  // model: resolution always overwrites it with the profile it actually matched.
  catalyst_profile_id: z.string().uuid().nullable().default(null),
});

export const CatalystsSchema = z.object({
  // 0 is a real answer: research that finds nobody worth tagging says so.
  catalysts: z.array(CatalystItemSchema).max(10),
});

export type CatalystItem = z.infer<typeof CatalystItemSchema>;
export type Catalysts = z.infer<typeof CatalystsSchema>;
