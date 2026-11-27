import { z } from "zod";
import { nomineeIdentityFields, requireNomineeIdentity } from "./nomineeIdentity";

// Nominee identity is `nominee_profile_id`; `x_handle` is derived by trigger and
// NULL for an X-less nominee — see ./nomineeIdentity.
const catalystsRowSchema = z
  .object({
    podcast_id: z.string().uuid(),
    ...nomineeIdentityFields,
    name: z.string().min(1).max(200),
    comment: z.string().nullish(),
    descriptor: z.string().nullish(),
    // NOT .url(): the seeding output schema (schemas/seeding/catalysts.ts) allows
    // any ≤500-char string here (the model returns a bare handle / "" when it
    // can't verify a real URL) and formatRows passes it through. Demanding a
    // valid URL on write would reject a row that passed generation. Bounded to
    // 500 to match the seeding schema.
    social_url: z.string().max(500).nullish(),
    image_url: z.string().max(500).nullish(),
    display_order: z.number().int().nullish(),
    created_by: z.string().uuid().nullish(),
    catalyst_profile_id: z.string().uuid().nullish(),
  })
  .strict();

export const catalystsInsertSchema = catalystsRowSchema.superRefine(requireNomineeIdentity);

// Derived from the un-refined base: an UPDATE matches an existing row by id, so
// it must not be forced to restate the nominee identity.
export const catalystsUpdateSchema = catalystsRowSchema.partial();

export type CatalystsInsert = z.infer<typeof catalystsInsertSchema>;
export type CatalystsUpdate = z.infer<typeof catalystsUpdateSchema>;
