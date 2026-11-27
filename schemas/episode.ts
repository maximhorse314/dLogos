import { z } from "zod";

export const EpisodeIdQuerySchema = z.object({
  id: z.string().uuid("Invalid episode ID"),
});

export const UpsertRatingSchema = z.object({
  // Half-star grid: 0.5–5 in 0.5 steps (matches the DB CHECK constraint).
  stars: z.number().min(0.5).max(5).multipleOf(0.5),
  review: z.string().trim().max(2000).optional(),
});

export const SaveKindSchema = z.enum(["watchlist", "favorite"]);

export const CreateEpisodeCommentSchema = z.object({
  content: z.string().trim().min(1).max(4000),
  timestamp_ms: z.number().int().min(0).nullable().optional(),
  // Clients send null for top-level comments — accept both null and absent.
  parent_comment_id: z.string().uuid().nullable().optional(),
});

export const ReportEpisodeCommentSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});
