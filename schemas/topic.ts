import { z } from "zod";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

/**
 * Schema for topic type validation
 */
const topicTypeSchema = z.enum(["statement", "question"], {
  errorMap: () => ({ message: "Type must be 'statement' or 'question'" }),
});

/**
 * Schema for topic sort options
 */
const topicSortSchema = z.enum(["most_upvoted", "trending", "most_recent"], {
  errorMap: () => ({ message: "Sort must be 'most_upvoted', 'trending', or 'most_recent'" }),
});

/**
 * Schema for creating a new topic
 */
export const CreateTopicSchema = z.object({
  type: topicTypeSchema.optional(),
  title: z
    .string()
    .min(1, "Title is required")
    .max(500, "Title cannot exceed 500 characters")
    .transform((val) => val.trim()),
  description: z
    .string()
    .max(2000, "Description cannot exceed 2000 characters")
    .transform((val) => val?.trim())
    .optional()
    .nullable(),
  nomination_id: z.string().uuid("Invalid nomination ID format").optional().nullable(),
  podcast_id: z.string().uuid("Invalid podcast ID format").optional().nullable(),
  // Canonical speaker identity. Required to attribute a topic to an X-less
  // speaker: their only URL key is a slug, and passing that as speaker_x_handle
  // fails the isValidTwitterHandle refine below (slugs contain '-' and exceed 15
  // chars), which 400'd the whole submission.
  speaker_profile_id: z.string().uuid("Invalid speaker profile ID format").optional().nullable(),
  speaker_x_handle: z
    .string()
    .optional()
    .nullable()
    .refine((val) => !val || isValidTwitterHandle(val), {
      message: "X handle must start with @ and can only contain letters, numbers, and underscores",
    })
    .transform((val) => (val ? formatTwitterHandle(val) : val)),
  source_url: z.string().url("Invalid source URL format").optional().nullable(),
});

/**
 * Schema for bulk creating topics (admin endpoint)
 */
export const BulkCreateTopicSchema = z.object({
  topics: z
    .array(
      z.object({
        podcast_id: z.string().uuid("Invalid podcast ID format"),
        speaker_x_handle: z
          .string()
          .min(1, "Speaker X handle is required")
          .refine((val) => isValidTwitterHandle(val), {
            message: "X handle must start with @ and can only contain letters, numbers, and underscores",
          })
          .transform((val) => formatTwitterHandle(val)),
        title: z
          .string()
          .min(1, "Title is required")
          .max(500, "Title cannot exceed 500 characters")
          .transform((val) => val.trim()),
        type: topicTypeSchema.optional(),
        description: z
          .string()
          .max(2000, "Description cannot exceed 2000 characters")
          .transform((val) => val?.trim())
          .optional()
          .nullable(),
        source_url: z.string().url("Invalid source URL format").optional().nullable(),
        asked_by: z
          .string()
          .optional()
          .nullable()
          .refine((val) => !val || isValidTwitterHandle(val), {
            message: "asked_by must be a valid X handle (e.g. @username)",
          })
          .transform((val) => (val ? formatTwitterHandle(val) : val)),
      })
    )
    .min(1, "At least one topic is required")
    .max(200, "Maximum 200 topics per request"),
  post_as_dlogos: z.boolean().optional(),
});

/**
 * Schema for updating an existing topic
 */
export const UpdateTopicSchema = z.object({
  title: z
    .string()
    .min(1, "Title is required")
    .max(500, "Title cannot exceed 500 characters")
    .transform((val) => val.trim())
    .optional(),
  description: z
    .string()
    .max(2000, "Description cannot exceed 2000 characters")
    .transform((val) => val?.trim())
    .optional()
    .nullable(),
});

/**
 * Schema for querying topics (GET /api/v2/topics)
 */
export const TopicsQuerySchema = z.object({
  nomination_id: z.string().uuid("Invalid nomination ID format").optional(),
  podcast_id: z.string().uuid("Invalid podcast ID format").optional(),
  speaker_x_handle: z
    .string()
    .optional()
    .refine((val) => !val || isValidTwitterHandle(val), {
      message: "X handle must start with @ and can only contain letters, numbers, and underscores",
    })
    .transform((val) => (val ? formatTwitterHandle(val) : val)),
  // Canonical speaker identity. Required to filter topics for an X-less speaker,
  // whose speaker_x_handle is NULL — filtering by handle silently returned the
  // wrong set (or nothing) for them. Prefer this over speaker_x_handle.
  speaker_profile_id: z.string().uuid("Invalid speaker profile ID format").optional(),
  type: topicTypeSchema.optional(),
  source: z.enum(["ai", "user"]).optional(),
  sort: topicSortSchema.default("most_upvoted"),
  trending_days: z.coerce.number().int().min(1).max(365).default(7),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/**
 * Schema for topic ID parameter
 */
export const TopicIdSchema = z.object({
  id: z.string().uuid("Invalid topic ID format"),
});

/**
 * Schema for creating a topic vote
 */
export const CreateTopicVoteSchema = z.object({
  // No additional fields needed - topic_id comes from URL, voter_id from auth
});

/**
 * Schema for creating a topic comment
 */
export const CreateTopicCommentSchema = z.object({
  content: z
    .string()
    .min(1, "Comment content is required")
    .max(2000, "Comment cannot exceed 2000 characters")
    .transform((val) => val.trim()),
  parent_id: z.string().uuid("Invalid parent comment ID format").optional().nullable(),
});

/**
 * Schema for updating a topic comment
 */
export const UpdateTopicCommentSchema = z.object({
  content: z
    .string()
    .min(1, "Comment content is required")
    .max(2000, "Comment cannot exceed 2000 characters")
    .transform((val) => val.trim()),
});

/**
 * Schema for querying topic comments
 */
export const TopicCommentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/**
 * Schema for topic voters query
 */
export const TopicVotersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(5),
});

// Type exports
export type CreateTopicInput = z.infer<typeof CreateTopicSchema>;
export type BulkCreateTopicInput = z.infer<typeof BulkCreateTopicSchema>;
export type UpdateTopicInput = z.infer<typeof UpdateTopicSchema>;
export type TopicsQueryInput = z.infer<typeof TopicsQuerySchema>;
export type TopicIdInput = z.infer<typeof TopicIdSchema>;
export type CreateTopicVoteInput = z.infer<typeof CreateTopicVoteSchema>;
export type CreateTopicCommentInput = z.infer<typeof CreateTopicCommentSchema>;
export type UpdateTopicCommentInput = z.infer<typeof UpdateTopicCommentSchema>;
export type TopicCommentsQueryInput = z.infer<typeof TopicCommentsQuerySchema>;
export type TopicVotersQueryInput = z.infer<typeof TopicVotersQuerySchema>;

