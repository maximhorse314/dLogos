import { z } from "zod";

/**
 * Valid share platforms
 */
const sharePlatformSchema = z.enum(
  ["x", "facebook", "whatsapp", "telegram", "text", "native", "copy_link"],
  {
    errorMap: () => ({
      message: "Platform must be one of: x, facebook, whatsapp, telegram, text, native, copy_link",
    }),
  }
);

/**
 * Schema for creating a topic share record
 */
export const CreateTopicShareSchema = z.object({
  topic_id: z.string().uuid("Invalid topic ID format"),
  platform: sharePlatformSchema,
});

/**
 * Schema for querying topic share counts
 */
export const TopicSharesCountSchema = z.object({
  topic_id: z.string().uuid("Invalid topic ID format").optional(),
  sharer_id: z.string().uuid("Invalid sharer ID format").optional(),
  platform: sharePlatformSchema.optional(),
  days: z.coerce.number().int().min(1).max(365).optional(),
});

// Type exports
export type CreateTopicShareInput = z.infer<typeof CreateTopicShareSchema>;
export type TopicSharesCountInput = z.infer<typeof TopicSharesCountSchema>;
