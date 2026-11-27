import { z } from "zod";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

const XHandleValidationMessage = "Twitter handle must start with @ and can only contain letters, numbers, and underscores";

export const RequiredXHandleSchema = z.string()
  .min(1, "Twitter handle is required")
  .refine(
    (val) => isValidTwitterHandle(val),
    { message: XHandleValidationMessage }
  )
  .transform(val => formatTwitterHandle(val));

export const OptionalXHandleSchema = z.string()
  .optional()
  .refine(
    (val) => !val || isValidTwitterHandle(val),
    { message: XHandleValidationMessage }
  )
  .transform(val => val ? formatTwitterHandle(val) : undefined);

// Slug-or-handle speaker identifier (X-less speakers only have a slug).
// Routes resolve it via resolveNomineeIdentifier.
const SpeakerIdentifierSchema = z
  .string()
  .trim()
  .min(1, "Speaker identifier is required")
  .max(100)
  .optional();

export const CreateKOLFavoriteSchema = z
  .object({
    identifier: SpeakerIdentifierSchema,
    // Back-compat for clients that still send the handle.
    x_handle: OptionalXHandleSchema,
    comment: z.string().optional(),
  })
  .refine((d) => !!(d.identifier || d.x_handle), {
    message: "identifier or x_handle is required",
  });

export const GetKOLFavoritesQuerySchema = z.object({
  userId: z.string().uuid("Invalid user ID format"),
  identifier: SpeakerIdentifierSchema,
  x_handle: OptionalXHandleSchema,
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(10).optional(),
});

export const DeleteKOLFavoriteSchema = z
  .object({
    identifier: SpeakerIdentifierSchema,
    x_handle: OptionalXHandleSchema,
  })
  .refine((d) => !!(d.identifier || d.x_handle), {
    message: "identifier or x_handle is required",
  });

export const KOLsListQuerySchema = z.object({
  sort_by: z.enum(["popularity", "votes_count", "votes_count_period"])
    .default("votes_count")
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10).optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  // The window for the votes_count_period sort. Optional, and the route
  // supplies a default for that sort rather than letting it fall through:
  // get_user_list returns the ALL-TIME total when no window is given, so a
  // period sort with no period is a lie, not a wider ranking.
  period_days: z.coerce.number().int().min(1).max(365).optional(),
});

export const KOLMomentsQuerySchema = z.object({
  x_handle: RequiredXHandleSchema,
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(10).optional(),
  status: z.string()
    .optional()
    .transform(val => {
      if (!val) return ["approved"];
      // Split by comma and validate each status
      const statuses = val.split(",").map(s => s.trim());
      const validStatuses = ["pending", "approved", "rejected"];

      // Check if all provided statuses are valid
      const invalidStatuses = statuses.filter(s => !validStatuses.includes(s));
      if (invalidStatuses.length > 0) {
        throw new Error(`Invalid status values: ${invalidStatuses.join(", ")}. Valid values are: ${validStatuses.join(", ")}`);
      }

      return statuses;
    })
});

export const GetKOLByXHandleSchema = z.object({
  xHandle: RequiredXHandleSchema,
});

export const CreateKOLMomentSchema = z.object({
  x_handle: RequiredXHandleSchema,
  asset_url: z.string().url("Invalid asset URL").optional(),
  why_submitted: z.string()
    .max(1000, "Submission reason cannot exceed 1000 characters")
    .optional()
});
