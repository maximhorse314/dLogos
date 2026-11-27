import { z } from "zod";

// Shared nominee-identity contract for the nomination-content tables
// (podcast_nomination_metadata, nomination_catalysts, nomination_updates).
//
// `nominee_profile_id` is the identity; `x_handle` is a DERIVED attribute the
// `tg_sync_content_nominee_profile` BEFORE trigger fills in from the profile
// (NULL when the nominee has no X account). So writers should send the profile
// id and omit the handle — sending both forces the trigger's "must agree" branch
// and turns any stale cached handle into a hard write failure.
//
// Both fields are optional here because two writers still coexist: ops-runner's
// campaign seeding sends `nominee_profile_id`, while the app's admin save path
// still sends `x_handle` (migration pending — see docs/tech-debt.md). The refine
// below enforces the invariant that actually matters: a row must carry AT LEAST
// ONE identity. Without it a row with neither would reach Postgres and fail on
// `nominee_profile_id NOT NULL`, surfacing a raw driver error to the client
// instead of a sanitized validation message.

/** Identity columns shared by the three nomination-content tables. */
export const nomineeIdentityFields = {
  nominee_profile_id: z.string().uuid().nullish(),
  // Nullable: an X-less nominee has no handle. Non-empty when present — '' is
  // not a valid handle and violates the table CHECK.
  x_handle: z.string().min(1).nullish(),
};

/**
 * Enforce "at least one nominee identity" on a nomination-content row.
 * Pass to `.superRefine` on the (strict) row schema.
 *
 * NOT applicable to `topics` or `podcast_embedded_media`, where a row with
 * neither field is legitimate (podcast-level topic / podcast-level media).
 */
export function requireNomineeIdentity(
  row: { nominee_profile_id?: string | null; x_handle?: string | null },
  ctx: z.RefinementCtx,
): void {
  if (row.nominee_profile_id || row.x_handle) return;
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    path: ["nominee_profile_id"],
    message: "a nominee identity is required: send nominee_profile_id (preferred) or x_handle",
  });
}
