import { z } from "zod";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

/**
 * Valid share platforms
 */
const sharePlatformSchema = z.enum(
  ["x", "facebook", "whatsapp", "telegram", "text", "native", "copy_link", "instagram", "threads"],
  {
    errorMap: () => ({
      message: "Platform must be one of: x, facebook, whatsapp, telegram, text, native, copy_link, instagram, threads",
    }),
  }
);

/**
 * Schema for creating a share record
 */
export const CreateNominationShareSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format"),
  x_handle: z
    .string()
    .min(1, "X handle is required")
    // `@handle` or a bare `handle`: the share chokepoint (`hooks/useShare.ts`) passes what its caller holds.
    .transform((val) => formatTwitterHandle(val) ?? "")
    .refine((val) => isValidTwitterHandle(val), {
      message: "X handle can only contain letters, numbers, and underscores",
    }),
  platform: sharePlatformSchema,
  sharer_email: z.string().email().optional(),
  anon_id: z.string().min(1).max(128).optional(),
});

/**
 * Schema for querying share counts
 */
export const NominationSharesCountSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format").optional(),
  x_handle: z
    .string()
    .optional()
    .refine((val) => !val || isValidTwitterHandle(val), {
      message: "X handle must start with @ and can only contain letters, numbers, and underscores",
    })
    .transform((val) => (val ? formatTwitterHandle(val) : val)),
  // The canonical nominee identity. Preferred over x_handle: it is what the
  // underlying RPC keys on, and it is the only one an X-less nominee has.
  // x_handle stays accepted for the legacy callers that still send it.
  nominee_profile_id: z.string().uuid("Invalid nominee profile ID format").optional(),
  platform: sharePlatformSchema.optional(),
  sharer_id: z.string().uuid("Invalid sharer ID format").optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
});

// Type exports
export type CreateNominationShareInput = z.infer<typeof CreateNominationShareSchema>;
export type NominationSharesCountInput = z.infer<typeof NominationSharesCountSchema>;
export type SharePlatform = z.infer<typeof sharePlatformSchema>;
