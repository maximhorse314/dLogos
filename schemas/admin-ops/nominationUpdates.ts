import { z } from "zod";
import { nomineeIdentityFields, requireNomineeIdentity } from "./nomineeIdentity";

// Insert schema for nomination_updates seed rows; matches formatRows exactly.
// Nominee identity is `nominee_profile_id`; `x_handle` is derived by trigger and
// NULL for an X-less nominee — see ./nomineeIdentity.
const nominationUpdatesRowSchema = z
  .object({
    podcast_id: z.string().uuid(),
    ...nomineeIdentityFields,
    title: z.string().max(200).nullish(),
    content: z.string().min(1),
    author_id: z.string().uuid().nullish(),
  })
  .strict();

export const nominationUpdatesInsertSchema = nominationUpdatesRowSchema.superRefine(requireNomineeIdentity);

// Derived from the un-refined base: an UPDATE matches an existing row by id, so
// it must not be forced to restate the nominee identity.
export const nominationUpdatesUpdateSchema = nominationUpdatesRowSchema.partial();

export type NominationUpdatesInsert = z.infer<typeof nominationUpdatesInsertSchema>;
export type NominationUpdatesUpdate = z.infer<typeof nominationUpdatesUpdateSchema>;
