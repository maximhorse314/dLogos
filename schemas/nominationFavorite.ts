import { z } from "zod";

// Slug-or-handle nominee identifier (X-less nominees only have a slug).
// Routes resolve it via resolveNomineeIdentifier.
const NomineeIdentifierSchema = z
  .string()
  .trim()
  .min(1, "Nominee identifier is required")
  .max(100);

export const CreateNominationFavoriteSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format"),
  identifier: NomineeIdentifierSchema,
});

export const DeleteNominationFavoriteSchema = CreateNominationFavoriteSchema;

export const GetNominationFavoritesQuerySchema = z.object({
  userId: z.string().uuid("Invalid user ID format"),
  // Single-favorite status check: both must be present (a nomination is the pair).
  podcast_id: z.string().uuid("Invalid podcast ID format").optional(),
  identifier: NomineeIdentifierSchema.optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(10).optional(),
});
