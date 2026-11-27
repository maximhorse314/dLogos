import { z } from "zod";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";

/**
 * Helper to create a boolean field that properly parses query string values
 * Handles: "false" -> false, "true" -> true, undefined -> defaultValue
 */
const booleanQueryParam = (defaultValue: boolean = true) =>
  z.preprocess(
    (val) => val === "false" ? false : val === "true" ? true : defaultValue,
    z.boolean().default(defaultValue)
  );

export const CreatePodcastNomVotesSchema = z.object({
  x_handle: z.string()
    .min(1, "X handle is required")
    .refine(
      (val) => isValidTwitterHandle(val),
      { message: "Twitter handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => formatTwitterHandle(val)),
  comment: z.string()
    .max(500, "Vote comment cannot exceed 500 characters")
    .optional(),
  // Optional field for categorizing the nominee (e.g., Bio, History, AI)
  field: z.string()
    .max(50, "Field cannot exceed 50 characters")
    .optional(),
  // Whether the voter has a personal connection and is willing to make an intro
  has_warm_connection: z.boolean().optional().default(false),
  warm_connection_details: z.string()
    .max(500, "Connection details cannot exceed 500 characters")
    .optional(),
});

export const DeletePodcastNomVotesSchema = z.object({
  x_handle: z.string()
    .min(1, "x_handle is required to delete a vote")
    .refine(
      (val) => isValidTwitterHandle(val), 
      { message: "X handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => formatTwitterHandle(val))
});

export const PodcastMomentsQuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID format"),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20).optional(),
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

export const CreatePodcastMomentSchema = z.object({
  asset_url: z.string().url("Invalid asset URL").optional(),
  why_submitted: z.string()
    .max(1000, "Submission reason cannot exceed 1000 characters")
    .optional()
});

export const PodcastEmbeddedMediaQuerySchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format").optional(),
  // Canonical nominee/speaker identity. Required to read media for an X-less
  // nominee: their x_handle is NULL, and the handle filter below both misses those
  // rows and rejects a profile slug outright (isValidTwitterHandle forbids hyphens).
  nominee_profile_id: z.string().uuid("Invalid nominee profile ID format").optional(),
  x_handle: z.string()
    .min(1, "X handle is required")
    .refine(
      (val) => isValidTwitterHandle(val),
      { message: "Twitter handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => formatTwitterHandle(val))
    .optional(),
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
    }),
  // Comma-joined list, same convention as `status` above. Defaults to
  // ["media"] (the historical single-type behavior) when omitted; a caller
  // asking for both types (e.g. "media,link") gets them merged and each row
  // still carries its own asset_type so the client can still tab/filter.
  asset_type: z.string()
    .optional()
    .transform(val => (val ? val.split(",").map(s => s.trim()) : ["media"]))
    .refine(
      (types): types is ("media" | "link")[] => types.every(t => t === "media" || t === "link"),
      { message: "Invalid asset_type value(s). Valid values are: media, link" }
    ),
  show_on_nomination: booleanQueryParam(false).optional(),
  show_on_podcast: booleanQueryParam(false).optional(),
  show_on_speaker: booleanQueryParam(false).optional(),
  page: z.coerce.number().int().min(1).default(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20).optional(),
}).refine(
  // nominee_profile_id is the only scoping key an X-less nominee/speaker has —
  // the route handler already treats it as sufficient on its own; this refine
  // must agree or every such request gets rejected before it ever reaches
  // that check.
  (data) => data.podcast_id || data.x_handle || data.nominee_profile_id,
  { message: "Either podcast_id, nominee_profile_id, or x_handle must be provided" }
);

export const CreatePodcastEmbeddedMediaSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format").optional().nullable(),
  x_handle: z.string()
    .min(1, "X handle is required")
    .refine(
      (val) => isValidTwitterHandle(val), 
      { message: "Twitter handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => formatTwitterHandle(val))
    .optional()
    .nullable(),
  asset_url: z.string().url("Invalid asset URL"),
  description: z.string()
    .max(1000, "Description cannot exceed 1000 characters")
    .optional()
    .nullable(),
  order: z.number().int().min(0).optional(),
  show_on_podcast: z.boolean().default(false).optional(),
  show_on_speaker: z.boolean().default(false).optional(),
  show_on_nomination: z.boolean().default(false).optional(),
  asset_type: z.enum(["media", "link"]).default("media").optional(),
  post_as_dlogos: z.boolean().optional(),
}).refine(
  (data) => data.podcast_id || data.x_handle,
  { message: "Either podcast_id or x_handle must be provided" }
);

export const UpdatePodcastEmbeddedMediaSchema = z.object({
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  asset_url: z.string().url("Invalid asset URL").optional(),
  description: z.string().max(1000, "Description cannot exceed 1000 characters").optional().nullable(),
  order: z.number().int().min(0).optional(),
  show_on_podcast: z.boolean().optional(),
  show_on_speaker: z.boolean().optional(),
  show_on_nomination: z.boolean().optional(),
  asset_type: z.enum(["media", "link"]).optional(),
});

export const PodcastEmbeddedMediaParamsSchema = z.object({
  id: z.string().uuid("Invalid media ID format"),
});

export const PodcastQueryParamsSchema = z.object({
  search: z.string().min(1).max(100).optional().transform(val => {
    if (!val) return val;
    try {
      return decodeURIComponent(val);
    } catch (error) {
      // If decoding fails, return the original value
      return val;
    }
  }),
  category: z.string().min(1).max(50).optional(),
  slug: z.string().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(12),
  sort_by: z.enum(["popularity", "votes_count", "votes_count_period", "created_at"]).default("votes_count"),
  days: z.coerce.number().int().min(1).max(365).optional(), // Number of past days for trending filter (omit = all time)
  is_featured: z.union([
		z.boolean(),
		z.enum(["true", "false"]).transform(val => val === "true")
	]).default(false),
});

export const UserFavoritesQuerySchema = z.object({
  userId: z.string().uuid("Invalid user ID format"),
  page: z.string().optional().transform((val) => val ? parseInt(val, 10) : 1),
  limit: z.string().optional().transform((val) => val ? parseInt(val, 10) : 20)
});

export const UpdateVoteCommentSchema = z.object({
  comment: z.string()
    .max(1000, "Comment cannot exceed 1000 characters")
    .optional()
    .transform(val => val?.trim())
});

export const PodcastNominationVotesCountSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format").optional(),
  x_handle: z.string()
    .optional()
    .refine(
      (val) => !val || isValidTwitterHandle(val), 
      { message: "X handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => val ? formatTwitterHandle(val) : val),
  voter_id: z.string().uuid("Invalid voter ID format").optional(),
  distinct_podcast: booleanQueryParam(true),
  distinct_x_handle: booleanQueryParam(true),
  distinct_voter: booleanQueryParam(true),
  days: z.coerce.number().int().min(1).max(365).optional(), // Filter by created_at within last N days
});

export const PodcastNominationsQuerySchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format").optional(),
  x_handle: z.string()
    .optional()
    .refine(
      (val) => !val || isValidTwitterHandle(val),
      { message: "X handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => val ? formatTwitterHandle(val) : val),
  voter_id: z.string().uuid("Invalid voter ID format").optional(),
  field: z.string().max(50, "Field cannot exceed 50 characters").optional(), // Filter by field category
  group_by_podcast: booleanQueryParam(true),
  group_by_x_handle: booleanQueryParam(true),
  group_by_voter: booleanQueryParam(true),
  page_nominations: z.coerce.number().int().min(1).default(1),
  page_votes: z.coerce.number().int().min(1).default(1),
  limit_nominations: z.coerce.number().int().min(1).max(100).default(10),
  limit_votes: z.coerce.number().int().min(1).max(100).default(10),
  include_podcast: booleanQueryParam(true),
  include_nominee: booleanQueryParam(true),
  include_voter: booleanQueryParam(true),
  include_votes: booleanQueryParam(true),
  include_votes_podcast: booleanQueryParam(true),
  include_votes_nominee: booleanQueryParam(true),
  include_votes_voter: booleanQueryParam(true),
  days: z.coerce.number().int().min(1).max(365).optional(), // Filter by created_at within last N days
  sort_votes_desc: booleanQueryParam(true), // Sort direction for votes: true = DESC (default), false = ASC
  sort_by: z.enum(["votes", "created_at"]).default("votes"), // Sort field: 'votes' (default) or 'created_at'
});

export const PodcastVotesQuerySchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format").optional(),
  x_handle: z.string()
    .optional()
    .refine(
      (val) => !val || isValidTwitterHandle(val), 
      { message: "X handle must start with @ and can only contain letters, numbers, and underscores" }
    )
    .transform(val => val ? formatTwitterHandle(val) : val),
  voter_id: z.string().uuid("Invalid voter ID format").optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  include_podcast: booleanQueryParam(true),
  include_nominee: booleanQueryParam(true),
  include_voter: booleanQueryParam(true),
});

/**
 * Reusable schema components for vote-related operations
 */

const xHandleSchema = z.string()
  .min(1, "X handle is required")
  .refine(
    (val) => isValidTwitterHandle(val),
    { message: "X handle must start with @ and can only contain letters, numbers, and underscores" }
  )
  .transform(val => formatTwitterHandle(val) ?? val);

const tweetUrlSchema = z
  .string()
  .transform((url) => {
    // Remove query parameters from the URL
    return url.split("?")[0];
  })
  .pipe(
    z.string()
      .url("Must be a valid URL")
      .refine(
        (url) => url.includes("x.com/"),
        { message: "URL must be from x.com" }
      )
      .refine(
        (url) => {
          const tweetUrlPattern = /^https?:\/\/(www\.)?(x\.com)\/\w+\/status\/\d+/;
          return tweetUrlPattern.test(url);
        },
        { message: "URL must be a valid tweet URL (e.g., https://x.com/username/status/1234567890)" }
      )
  );

// Schema for individual vote item
const VoteItemSchema = z.object({
  nominee: xHandleSchema,
  voter: xHandleSchema,
  tweetUrl: tweetUrlSchema.optional(),
  timestamp: z.string().datetime("Invalid ISO 8601 datetime format").optional(), // Optional manual timestamp
  // Original tweet body, if the CSV provides it. When set, this is written to
  // nomination_signatures.comment (preferred over anything fetched from X).
  tweetText: z.string().trim().max(10000).optional(),
});

/**
 * Schema for adding voters to a nomination
 * Supports both single vote and batch operations (up to 100 votes)
 * 
 * Single vote mode: Provide nominee, voter, and optional tweetUrl
 * Batch mode: Provide votes array with up to 100 items
 */
export const AddVoterSchema = z.object({
  podcastId: z.string().uuid("Invalid podcast ID format").optional(),
  podcastSlug: z.string().min(1, "Podcast slug is required").optional(),
  // Single vote fields (for backward compatibility)
  nominee: xHandleSchema.optional(),
  voter: xHandleSchema.optional(),
  tweetUrl: tweetUrlSchema.optional(),
  // Batch vote fields
  votes: z.array(VoteItemSchema)
    .min(1, "At least one vote is required")
    .max(100, "Maximum 100 votes per request")
    .optional(),
}).refine(
  (data) => {
    const hasId = !!data.podcastId;
    const hasSlug = !!data.podcastSlug;
    // Exactly one must be provided (mutually exclusive)
    return (hasId && !hasSlug) || (!hasId && hasSlug);
  },
  { message: "Either podcastId or podcastSlug must be provided, but not both" }
).refine(
  (data) => {
    const hasSingleVote = !!data.nominee && !!data.voter;
    const hasBatchVotes = !!data.votes && data.votes.length > 0;
    // Either single vote OR batch votes must be provided (mutually exclusive)
    return (hasSingleVote && !hasBatchVotes) || (!hasSingleVote && hasBatchVotes);
  },
  { message: "Either provide nominee/voter for single vote OR votes array for batch, but not both" }
);

export const CreatePodcastSchema = z.object({
  name: z.string()
    .min(1, "Podcast name is required")
    .max(500, "Podcast name cannot exceed 500 characters")
    .transform(val => val.trim()),
  description: z.string()
    .min(1, "Description is required")
    .max(5000, "Description cannot exceed 5000 characters")
    .transform(val => val.trim()),
  image_url: z.string()
    .min(1, "Cover image URL is required")
    .url("Cover image URL must be a valid URL")
    .transform(val => val.trim()),
  categories: z.array(
    z.string()
      .min(1, "Category cannot be empty")
      .max(100, "Category cannot exceed 100 characters")
      .transform(val => val.trim().toLowerCase())
  ).min(1, "At least one category is required"),
  itunes_id: z.string().nullish(),
  feed_url: z.union([
    z.string().url("Feed URL must be a valid URL").transform(val => val.trim()),
    z.literal(""),
    z.null(),
    z.undefined()
  ]).optional(),
  website_url: z.union([
    z.string().url("Website URL must be a valid URL").transform(val => val.trim()),
    z.literal(""),
    z.null(),
    z.undefined()
  ]).optional(),
  total_episodes_count: z.coerce.number()
    .int("Total episodes must be an integer")
    .min(0, "Total episodes cannot be negative")
    .default(0),
  author_name: z.union([
    z.string().max(200, "Author name cannot exceed 200 characters"),
    z.null(),
    z.undefined()
  ]).optional(),
  author_email: z.union([
    z.string().email("Invalid email format"),
    z.null(),
    z.undefined()
  ]).optional()
});

export type CreatePodcastNomVotesInput = z.infer<typeof CreatePodcastNomVotesSchema>;
export type DeletePodcastNomVotesInput = z.infer<typeof DeletePodcastNomVotesSchema>;
export type PodcastMomentsQueryInput = z.infer<typeof PodcastMomentsQuerySchema>;
export type CreatePodcastMomentInput = z.infer<typeof CreatePodcastMomentSchema>;
export type PodcastEmbeddedMediaQueryInput = z.infer<typeof PodcastEmbeddedMediaQuerySchema>;
export type CreatePodcastEmbeddedMediaInput = z.infer<typeof CreatePodcastEmbeddedMediaSchema>;
export type UpdatePodcastEmbeddedMediaInput = z.infer<typeof UpdatePodcastEmbeddedMediaSchema>;
export type PodcastEmbeddedMediaParamsInput = z.infer<typeof PodcastEmbeddedMediaParamsSchema>;
export type PodcastQueryParams = z.infer<typeof PodcastQueryParamsSchema>;
export type UserFavoritesQueryInput = z.infer<typeof UserFavoritesQuerySchema>;
export type UpdateVoteCommentInput = z.infer<typeof UpdateVoteCommentSchema>; 
export type AddVoterRequest = z.infer<typeof AddVoterSchema>;
export type CreatePodcastInput = z.infer<typeof CreatePodcastSchema>;
export type PodcastNominationVotesCountInput = z.infer<typeof PodcastNominationVotesCountSchema>;
export type PodcastNominationsQueryInput = z.infer<typeof PodcastNominationsQuerySchema>;
export type PodcastVotesQueryInput = z.infer<typeof PodcastVotesQuerySchema>;

/**
 * Schema for external bulk vote upload via API key auth.
 * Accepts a raw CSV string and a podcast URL/slug.
 */
export const ExternalUploadVotesSchema = z.object({
  podcast_url: z.string()
    .min(1, "Podcast URL or slug is required"),
  csv: z.string()
    .min(1, "CSV content is required"),
});

export type ExternalUploadVotesInput = z.infer<typeof ExternalUploadVotesSchema>;

export const SubmitPodcastEmbeddedMediaSchema = z.object({
  podcast_id: z.string().uuid("Invalid podcast ID format"),
  asset_url: z.string().url("Invalid asset URL"),
  description: z.string().max(500, "Description cannot exceed 500 characters").optional().nullable(),
  asset_type: z.enum(["media", "link"]).default("media"),
  // Optional fields for nomination/speaker submissions. Defaults preserve the
  // current Community Highlights behavior (podcast-only). The speaker is named by
  // their profile slug.
  speaker: z.string().trim().min(1, "speaker cannot be empty").max(200).optional().nullable(),
  show_on_podcast: z.boolean().default(true),
  show_on_speaker: z.boolean().default(false),
  show_on_nomination: z.boolean().default(false),
});

export type SubmitPodcastEmbeddedMediaInput = z.infer<typeof SubmitPodcastEmbeddedMediaSchema>;
